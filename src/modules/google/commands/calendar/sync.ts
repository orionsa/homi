import type { Database } from "@/lib/db/client";
import {
  withSystemTransaction,
  withUserSnapshot,
  withUserTransaction,
  type Transaction,
} from "@/lib/db/transaction";
import { log } from "@/lib/log";
import type { Day } from "@/lib/months";
import { localDayAndTime } from "@/lib/zoned-time";
import {
  isTaskError,
  listForPersonalCalendar,
  personalCalendarFingerprint,
  type PersonalCalendarThing,
} from "@/modules/tasks";

import { GoogleCallError, type GoogleClient } from "../../client/google-client";
import { requireAdult } from "../../current";
import { isGoogleError } from "../../errors";
import { calendarDiff, type SentEntry, type WantedEntry } from "../../rules/calendar-diff";
import { calendarEntry, calendarEntryHash } from "../../rules/calendar-entry";
import { open } from "../../rules/token-crypto";
import { withdrawCalendarStopped } from "../../notify";
import { failureCode, isAccessLost } from "../runs";
import { countCalendarFailure } from "./failures";
import { removeCalendars } from "./remove";
import { CALENDAR_UNSURE } from "../../rules/calendar-failure";
import {
  claimCalendar,
  confirmEntry,
  findCalendars,
  forgetEntry,
  isStillClaimed,
  readKeptFromBefore,
  readOwnCalendar,
  readSentEntries,
  recordCalendarUnsure,
  recordSynced,
  releaseCalendar,
  restartEntry,
  saveCalendarId,
  startEntry,
  type ActiveCalendar,
} from "./store";

/**
 * Keeping each connected adult's "Homi" calendar as Homi has it (spec 013,
 * User Stories 1–4; research R3–R5): compare what should be there with what was
 * sent, and send the difference. One way only: nothing is ever read from Google
 * into Homi's appointments and events (AC-4.1).
 *
 * The system role only finds the connections and writes the google schema. An
 * adult's appointments and events are read as that adult, under their own
 * row-level security. No transaction is open while Google answers.
 */

/** How many adults one run brings up to date; the next run takes the rest. */
export const CALENDARS_PER_RUN = 20;
/** No new call to Google starts after this long: after a change, and in the job (research R4). */
const STOP_CALLING_MS = { house: 60_000, all: 200_000 };
/** What the removals after a sync may take on top of that. */
const LAST_REMOVALS_MS = 20_000;
/** Changes that keep coming while a sync is going are left to the next run after this many rounds. */
const MAX_ROUNDS = 5;

export type SyncOptions = {
  client: GoogleClient;
  tokenKey: Buffer;
  /** The app's own address, for each entry's link. */
  appUrl: string;
  /** One house, after a change in it. Every house when left out. */
  houseId?: string;
  /** No new call to Google starts after this, when it's sooner than the usual limit. */
  deadline?: Date;
  /** Only passed by tests. */
  clock?: () => Date;
  /** Only passed by tests, which share a database: the houses to look at. */
  houses?: readonly string[];
};

type Run = SyncOptions & { db: Database; clock: () => Date; isLate: () => boolean };

/** Syncs the calendars that differ, one adult after the other. One that fails doesn't stop the others. */
export async function syncCalendars(db: Database, options: SyncOptions): Promise<void> {
  const clock = options.clock ?? (() => new Date());
  const limit = options.houseId ? STOP_CALLING_MS.house : STOP_CALLING_MS.all;
  const stopAt = Math.min(clock().getTime() + limit, options.deadline?.getTime() ?? Infinity);
  const run: Run = { ...options, db, clock, isLate: () => clock().getTime() >= stopAt };

  const houses = options.houseId ? [options.houseId] : options.houses;
  const calendars = await withSystemTransaction((tx) => findCalendars(tx, houses), db);
  const worked: string[] = [];
  for (const calendar of calendars) {
    if (run.isLate() || worked.length >= CALENDARS_PER_RUN) break;
    try {
      if (await syncOne(run, calendar)) worked.push(calendar.id);
    } catch (error) {
      // They've just left, or their house was deleted: there's nothing to sync now.
      if (!isStopped(error)) log.error("A calendar sync couldn't be recorded", { error });
    }
  }

  // Someone who disconnected or left while their sync was going: whoever came
  // to remove the calendar found it taken, so it's removed now (research R9).
  if (worked.length === 0) return;
  const { client, tokenKey } = options;
  const deadline = new Date(stopAt + LAST_REMOVALS_MS);
  await removeCalendars(db, { google: { client, tokenKey }, connections: worked, deadline, clock });
}

/**
 * Goes round until nothing differs. After each round the claim is released and
 * only then the fingerprint is compared again. So a change that came while this
 * sync had the claim, and whose own sync therefore left, isn't missed (research R4).
 * Answers whether there was anything to do.
 */
async function syncOne(run: Run, calendar: ActiveCalendar): Promise<boolean> {
  let worked = false;
  for (let round = 0; round < MAX_ROUNDS && !run.isLate(); round++) {
    const same = await withUserTransaction(
      calendar.user,
      (tx) => isUpToDate(tx, calendar.id),
      run.db,
    );
    if (same) break;
    const claim = await system(run, (tx) => claimCalendar(tx, calendar.id, run.clock()));
    if (!claim) break;
    worked = true;
    if (!(await syncClaimed(run, calendar, claim))) break;
  }
  return worked;
}

const system = <T>(run: Run, step: (tx: Transaction) => Promise<T>) =>
  withSystemTransaction(step, run.db);

/** The cheap first question: a few bytes, and usually the only one (research R3). */
async function isUpToDate(tx: Transaction, connectionId: string): Promise<boolean> {
  const own = await readOwnCalendar(tx, connectionId);
  if (!own) return true;
  if (own.syncedFingerprint === null) return false;
  const keep = await readKeptFromBefore(tx, connectionId, own.syncsFrom);
  const now = await personalCalendarFingerprint(tx, { from: own.syncsFrom, keep });
  return now === own.syncedFingerprint;
}

/** The connection ended, or the adult left, while the sync was going. */
class StoppedError extends Error {}
/** The run has no time for another call. The next one goes on from here. */
class OutOfTimeError extends Error {}
/**
 * Google may have made a calendar without Homi hearing its id. Trying again at
 * once could make one more each time, so the next try waits an hour (R5).
 */
class CalendarUnsureError extends GoogleCallError {
  constructor() {
    super("temporary", CALENDAR_UNSURE);
  }
}
/** Any answer but a refusal (4xx) or "busy" (503) can hide a calendar that was made. */
const mayHaveMadeOne = (error: unknown) =>
  error instanceof GoogleCallError &&
  error.kind === "temporary" &&
  !(
    error.status !== undefined &&
    ((error.status >= 400 && error.status < 500) || error.status === 503)
  );

/** The person deleted the "Homi" calendar in Google. */
class CalendarGoneError extends GoogleCallError {
  constructor() {
    super("gone", "calendar_gone");
  }
}

const isStopped = (error: unknown) =>
  error instanceof StoppedError || isGoogleError(error) || isTaskError(error);

/** One round, once claimed. False when it didn't complete; the claim is released either way. */
async function syncClaimed(
  run: Run,
  calendar: ActiveCalendar,
  claim: { calendarId: string | null; secret: Buffer },
): Promise<boolean> {
  try {
    const plan = await withUserSnapshot(calendar.user, (tx) => readPlan(tx, calendar.id), run.db);
    await sendDifference(run, calendar, claim, plan);
    await system(run, async (tx) => {
      await recordSynced(tx, calendar.id, { fingerprint: plan.fingerprint, at: run.clock() });
      await withdrawCalendarStopped(tx, calendar.id);
      await releaseCalendar(tx, calendar.id);
    });
    return true;
  } catch (error) {
    await system(run, async (tx) => {
      if (!isStopped(error) && !(error instanceof OutOfTimeError)) {
        await recordFailure(tx, run, calendar, claim.secret, error);
      }
      await releaseCalendar(tx, calendar.id);
    });
    return false;
  }
}

async function recordFailure(
  tx: Transaction,
  run: Run,
  calendar: ActiveCalendar,
  secret: Buffer,
  error: unknown,
): Promise<void> {
  const code = failureCode(error);
  if (code === "internal") log.error("A calendar sync broke", { error });
  else log.warn("A calendar sync failed", { code });
  const kind = isAccessLost(error)
    ? "access_lost"
    : error instanceof CalendarGoneError
      ? "calendar_gone"
      : "temporary";
  await countCalendarFailure(tx, calendar, { kind, code, secret, at: run.clock() });
}

type Plan = {
  timeZone: string;
  wanted: WantedEntry[];
  sent: SentEntry[];
  /** What the calendar matches once the difference is sent. */
  fingerprint: string;
};

/** What should be there and what was sent, at one moment. As the adult. */
async function readPlan(tx: Transaction, connectionId: string): Promise<Plan> {
  const { house } = await requireAdult(tx);
  const own = await readOwnCalendar(tx, connectionId);
  if (!own) throw new StoppedError();
  const { timeZone } = house;
  const from = own.syncsFrom;
  const sent = await readSentEntries(tx, connectionId);
  const things = await listForPersonalCalendar(tx, {
    from,
    // Something moved to a day before that keeps its entry (spec, edge cases).
    keep: sent.map((entry) => entry.sourceId),
  });
  const fingerprint = await personalCalendarFingerprint(tx, {
    from,
    // The same things as `readKeptFromBefore` will find once this is sent.
    keep: things.filter((thing) => lastDayOf(thing, timeZone) < from).map((thing) => thing.id),
  });
  const wanted = things.map((thing) => ({ thing, hash: calendarEntryHash(thing, timeZone) }));
  return { timeZone, wanted, sent, fingerprint };
}

const lastDayOf = ({ time }: PersonalCalendarThing, timeZone: string): Day =>
  "firstDay" in time ? time.lastDay : localDayAndTime(time.endsAt ?? time.startsAt, timeZone).day;

/** Makes the calendar when there's none yet, then sends what differs, one entry at a time. */
async function sendDifference(
  run: Run,
  calendar: ActiveCalendar,
  claim: { calendarId: string | null; secret: Buffer },
  { timeZone, wanted, sent }: Plan,
): Promise<void> {
  const { client, tokenKey, appUrl } = run;
  const { add, update, remove } = calendarDiff(wanted, sent);
  if (claim.calendarId && add.length + update.length + remove.length === 0) return;

  /** Right before every write: is there still time, and is the connection still active? */
  const beforeWriting = async <T>(also: (tx: Transaction) => Promise<T>): Promise<T> => {
    if (run.isLate()) throw new OutOfTimeError();
    return system(run, async (tx) => {
      if (!(await isStillClaimed(tx, calendar.id))) throw new StoppedError();
      return also(tx);
    });
  };
  const nothingElse = async () => {};

  if (run.isLate()) throw new OutOfTimeError();
  const binding = {
    purpose: "calendar",
    connectionId: calendar.id,
    memberId: calendar.memberId,
  } as const;
  const access = await client.accessToken(open(claim.secret, tokenKey, binding));

  let calendarId = claim.calendarId;
  if (!calendarId) {
    await beforeWriting(nothingElse);
    let made: string;
    try {
      made = (await client.createCalendar(access, timeZone)).calendarId;
    } catch (error) {
      if (!mayHaveMadeOne(error)) throw error;
      await system(run, (tx) => recordCalendarUnsure(tx, calendar.id));
      throw new CalendarUnsureError();
    }
    calendarId = made;
    await system(run, (tx) => saveCalendarId(tx, calendar.id, made));
  }
  const target = calendarId;

  /** "Not found" is the same answer for an entry and for its calendar, so this looks (research R7). */
  const checkCalendar = async () => {
    if (!(await client.calendarExists(access, target))) throw new CalendarGoneError();
  };

  const insert = async (entry: SentEntry, thing: PersonalCalendarThing) => {
    try {
      return await client.insertEntry(
        access,
        target,
        calendarEntry(thing, { entryId: entry.entryId, timeZone, appUrl }),
      );
    } catch (error) {
      if (error instanceof GoogleCallError && error.kind === "gone") await checkCalendar();
      throw error;
    }
  };

  const put = async ({ thing, hash }: WantedEntry, before: SentEntry | null) => {
    const lastDay = lastDayOf(thing, timeZone);
    let entry = await beforeWriting(
      async (tx) => before ?? (await startEntry(tx, calendar, thing, lastDay)),
    );
    for (;;) {
      if (entry.sentHash === null) {
        if ((await insert(entry, thing)) === "done") break;
        // An earlier try got there, though its answer didn't: it's replaced instead.
        await beforeWriting(nothingElse);
      }
      const { entryId } = entry;
      const sending = calendarEntry(thing, { entryId, timeZone, appUrl });
      if ((await client.replaceEntry(access, target, sending)) === "done") break;
      // Deleted by hand, and Google won't bring it back: a new one takes its place (AC-4.3).
      await checkCalendar();
      const gone = entry;
      entry = await beforeWriting((tx) => restartEntry(tx, gone));
    }
    const confirmed = entry;
    await system(run, (tx) => confirmEntry(tx, confirmed, hash, lastDay));
  };

  for (const entry of remove) {
    await beforeWriting(nothingElse);
    if ((await client.deleteEntry(access, target, entry.entryId)) === "missing") {
      await checkCalendar();
    }
    await system(run, (tx) => forgetEntry(tx, entry));
  }
  for (const each of update) await put(each.wanted, each.sent);
  for (const each of add) await put(each.wanted, each.sent);
}
