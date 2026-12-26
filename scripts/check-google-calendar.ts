/**
 * Asks real Google the three questions Calendar sync is built on (spec 013,
 * T006; research R14):
 *
 *   npm run google:check-calendar
 *
 * 1. Does an update bring back an entry that was deleted by hand?
 * 2. What does looking at a deleted calendar answer?
 * 3. Once the calendar is gone, does the Google Sheets connection still work?
 *
 * It needs real Google set up on this computer (docs/runbooks/accounts-setup.md,
 * 9.7) and an adult who connected both Google Sheets and Google Calendar in the
 * local app. It makes a calendar called "Homi check", asks for things to be
 * deleted in it by hand, and never touches another calendar. Only this
 * computer's own database is read, and nothing in it changes. It prints no
 * token, address or id.
 *
 * It talks to Google itself, with the smallest requests that answer the
 * questions, because the app's own client hides these exact answers. Written in
 * plain TypeScript that Node 24 runs directly (no build step).
 */
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

// Straight from its file: the module's index can't be loaded without a build.
import { open, tokenKeyFrom } from "../src/modules/google/rules/token-crypto.ts";
import { localDatabase } from "./google-next-night.ts";

export type Google = {
  clientId: string;
  clientSecret: string;
  tokenUrl: string;
  calendarsUrl: string;
  filesUrl: string;
};
export type Tokens = { calendar: string; drive: string };

/** Real Google's addresses with this computer's client, or a plain-language problem. */
export function realGoogle(env: Record<string, string | undefined>): Google | string {
  if (env.GOOGLE_ACCOUNTS_URL || env.GOOGLE_API_URL) {
    return "This checks real Google, and .env.local points at the fake one. Follow the setup guide, part 9.7, first.";
  }
  if (!env.GOOGLE_DRIVE_CLIENT_ID || !env.GOOGLE_DRIVE_CLIENT_SECRET || !env.GOOGLE_TOKEN_KEY) {
    return "The Google settings are missing from .env.local. Follow the setup guide, part 9.7, first.";
  }
  return {
    clientId: env.GOOGLE_DRIVE_CLIENT_ID,
    clientSecret: env.GOOGLE_DRIVE_CLIENT_SECRET,
    tokenUrl: "https://oauth2.googleapis.com/token",
    calendarsUrl: "https://www.googleapis.com/calendar/v3/calendars",
    filesUrl: "https://www.googleapis.com/drive/v3/files",
  };
}

/** Both accesses of the adult who connected both, the latest one if there are several. */
export async function readTokens(sql: postgres.Sql, key: Buffer): Promise<Tokens | string> {
  const [found] = await sql<
    {
      member: string;
      calendar: string;
      calendar_secret: Buffer;
      drive: string;
      drive_secret: Buffer;
    }[]
  >`
    select c.member_id as member, c.id as calendar, ct.secret as calendar_secret,
      d.id as drive, dt.secret as drive_secret
    from google.calendar_connections c
    join google.calendar_tokens ct on ct.connection_id = c.id and ct.secret is not null
    join google.drive_connections d
      on d.member_id = c.member_id and d.ended_at is null and d.deleted_at is null
    join google.drive_tokens dt on dt.connection_id = d.id and dt.secret is not null
    where c.ended_at is null and c.deleted_at is null
    order by c.connected_at desc limit 1`;
  if (!found) {
    return "Nobody here has connected both Google Sheets and Google Calendar. Connect both in the local app as the same person, then run this again.";
  }
  const memberId = found.member;
  try {
    return {
      calendar: open(found.calendar_secret, key, {
        purpose: "calendar",
        connectionId: found.calendar,
        memberId,
      }),
      drive: open(found.drive_secret, key, {
        purpose: "drive",
        connectionId: found.drive,
        memberId,
      }),
    };
  } catch {
    return "The saved access doesn't open with this GOOGLE_TOKEN_KEY. Connect both again in the local app.";
  }
}

/** Something Google said that stops the check. Holds a status, never Google's text. */
class Stopped extends Error {}

type Answer = { status: number; body: Record<string, unknown> };

async function call(url: string, init: RequestInit): Promise<Answer> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new Stopped("Google didn't answer. Check the internet connection and run this again.");
  }
  const body: unknown = await response.json().catch(() => null);
  return {
    status: response.status,
    body: typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {},
  };
}

/**
 * The whole check. `ask` shows a request and waits until the person did it;
 * `say` prints a line.
 */
export async function checkCalendar(
  google: Google,
  tokens: Tokens,
  ask: (request: string) => Promise<void>,
  say: (line: string) => void,
): Promise<void> {
  /** A short-lived access from a lasting one, or the status Google refused with. */
  const accessFrom = async (refreshToken: string): Promise<string | number> => {
    const { status, body } = await call(google.tokenUrl, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: google.clientId,
        client_secret: google.clientSecret,
      }),
    });
    return status === 200 && typeof body.access_token === "string" ? body.access_token : status;
  };
  const withAccess = (access: string) => (method: string, url: string, body?: object) =>
    call(url, {
      method,
      headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  /** 200 when the Sheets connection works, from a new access each time. */
  const sheetsStatus = async (): Promise<number> => {
    const access = await accessFrom(tokens.drive);
    if (typeof access === "number") return access;
    return (await withAccess(access)("GET", `${google.filesUrl}?pageSize=1&fields=files(id)`))
      .status;
  };

  const before = await sheetsStatus();
  if (before !== 200) {
    throw new Stopped(
      `The Google Sheets connection doesn't work to begin with (Google answered ${before}). Connect it again, then run this again.`,
    );
  }
  const access = await accessFrom(tokens.calendar);
  if (typeof access === "number") {
    throw new Stopped(
      `The Google Calendar connection doesn't work (Google answered ${access}). Connect it again, then run this again.`,
    );
  }
  const api = withAccess(access);

  const timeZone = "Asia/Jerusalem";
  const made = await api("POST", `${google.calendarsUrl}?fields=id`, {
    summary: "Homi check",
    timeZone,
  });
  if (made.status !== 200 || typeof made.body.id !== "string") {
    throw new Stopped(`Google didn't make the calendar (it answered ${made.status}).`);
  }
  // The only calendar anything below touches.
  const calendar = `${google.calendarsUrl}/${encodeURIComponent(made.body.id)}`;

  try {
    const start = new Date(Date.now() + 24 * 60 * 60_000);
    const entry = {
      id: randomBytes(16).toString("hex"),
      status: "confirmed",
      summary: "Homi check: delete me",
      description: "",
      start: { dateTime: start.toISOString(), timeZone },
      end: { dateTime: new Date(start.getTime() + 60 * 60_000).toISOString(), timeZone },
      transparency: "opaque",
      reminders: { useDefault: false, overrides: [] },
    };
    const entryUrl = `${calendar}/events/${entry.id}`;
    const added = await api("POST", `${calendar}/events?sendUpdates=none`, entry);
    if (added.status !== 200) {
      throw new Stopped(`Google didn't add the entry (it answered ${added.status}).`);
    }

    /** So "not found" for the entry can't mean that the whole calendar is gone. */
    const calendarStatus = async () => (await api("GET", `${calendar}?fields=id`)).status;

    let request =
      'In Google Calendar there\'s a new calendar, "Homi check". Tomorrow at this time it has "Homi check: delete me". Delete that entry.';
    for (;;) {
      await ask(request);
      const { status, body } = await api("GET", `${entryUrl}?fields=status`);
      if (status === 404 || status === 410 || (status === 200 && body.status === "cancelled"))
        break;
      if (status !== 200)
        throw new Stopped(`Google didn't show the entry (it answered ${status}).`);
      request = "Google says the entry is still there. Delete it, wait a few seconds, and go on.";
    }
    const stillThere = await calendarStatus();
    if (stillThere !== 200) {
      throw new Stopped(
        `The calendar itself can't be opened any more (Google answered ${stillThere}). Run this again, and delete only the entry at the first step.`,
      );
    }
    const updated = await api("PUT", `${entryUrl}?sendUpdates=none`, entry);
    if (updated.status !== 200 && updated.status !== 404 && updated.status !== 410) {
      throw new Stopped(`Google didn't answer the first question (it answered ${updated.status}).`);
    }
    let back = false;
    if (updated.status === 200) {
      const again = await api("GET", `${entryUrl}?fields=status`);
      if (again.status !== 200) {
        throw new Stopped(
          `Google didn't show the entry after the update (it answered ${again.status}). Run this again.`,
        );
      }
      back = again.body.status === "confirmed";
    }
    say(
      `Answer 1: ${back ? "YES, an update brings back" : "NO, an update doesn't bring back"} an entry deleted by hand (Google answered ${updated.status}).`,
    );

    request =
      'Now delete the whole calendar: in Google Calendar on a computer, "Homi check" → Settings → Remove calendar → Delete.';
    let looked: number;
    for (let round = 1; ; round += 1) {
      await ask(request);
      looked = await calendarStatus();
      // Google may go on answering 200: after three looks, that's the answer.
      if (looked !== 200 || round === 3) break;
      request =
        "Google says the calendar is still there. Check it was deleted, wait a few seconds, and go on.";
    }
    // Being busy, or an access that ran out, says nothing about deleted calendars.
    if (![200, 403, 404, 410].includes(looked)) {
      throw new Stopped(
        `Google didn't answer the second question (it answered ${looked}). Run this again.`,
      );
    }
    say(
      looked === 200
        ? "Answer 2: Google still answers 200 after three looks. If you did delete the calendar, that's the answer; if not, run this again."
        : `Answer 2: looking at a deleted calendar answers ${looked}.`,
    );
  } finally {
    // Already gone when the person deleted it.
    const removed = await api("DELETE", calendar).catch(() => null);
    if (!removed || ![200, 204, 404, 410].includes(removed.status)) {
      say('The calendar "Homi check" couldn\'t be removed. Delete it by hand in Google Calendar.');
    }
  }

  const after = await sheetsStatus();
  say(
    after === 200
      ? "Answer 3: YES, the Google Sheets connection still works after the calendar is gone."
      : `Answer 3: NO, the Google Sheets connection stopped working (Google answered ${after}).`,
  );
}

async function main(): Promise<void> {
  const fail = (problem: string) => {
    console.error(problem);
    process.exitCode = 1;
  };
  const database = localDatabase(process.env);
  if (typeof database === "string") return fail(database);
  const google = realGoogle(process.env);
  if (typeof google === "string") return fail(google);

  const sql = postgres(database.href, { max: 1, onnotice: () => {} });
  let tokens: Tokens | string;
  try {
    tokens = await readTokens(sql, tokenKeyFrom(process.env.GOOGLE_TOKEN_KEY!));
  } finally {
    await sql.end();
  }
  if (typeof tokens === "string") return fail(tokens);

  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  // Ctrl+C and Ctrl+D stop the question, so the calendar is still removed on the way out.
  const stop = new AbortController();
  terminal.on("close", () => stop.abort());
  terminal.on("SIGINT", () => stop.abort());
  try {
    await checkCalendar(
      google,
      tokens,
      async (request) => {
        await terminal
          .question(`\n${request}\nThen press Enter. `, { signal: stop.signal })
          .catch(() => {
            throw new Stopped("Stopped.");
          });
      },
      (line) => console.log(`\n${line}`),
    );
    console.log("\nDone. Send Claude the three answers.");
  } catch (error) {
    // Anything else is a fault here, and could quote an address of Google's.
    fail(error instanceof Stopped ? `\n${error.message}` : "\nThe check failed unexpectedly.");
  } finally {
    terminal.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
