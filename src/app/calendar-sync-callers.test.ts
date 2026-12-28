import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

// Spec 013 (research R4; AC-3.3): a change in tasks or events reaches Google
// Calendar right after the answer only if the place that made it says so. This
// check makes sure none forgets: a new command must be put in one of the two
// lists below, and every place that calls a changing one must start the sync.

const SRC = join(process.cwd(), "src");
const APP = join(SRC, "app");

/** Can change what's in someone's calendar. */
const CHANGING = [
  "answerTask",
  "cancelTask",
  "createEvent",
  "createTask",
  "deleteEvent",
  "restoreEvent",
  "deleteTask",
  "restoreTask",
  "markDone",
  "undoDone",
  "takeTask",
  "updateEvent",
  "updateTask",
];
/** Never does, or not from the app, with the reason. */
const NOT_CHANGING: Record<string, string> = {
  addComment: "comments aren't sent",
  updateComment: "comments aren't sent",
  deleteComment: "comments aren't sent",
  addPhoto: "photos aren't sent",
  removePhoto: "photos aren't sent",
  restorePhoto: "photos aren't sent",
  setHouseDefaults: "reminders aren't sent",
  createRenewalTask: "a renewal is a to-do",
  cancelRenewalTask: "a renewal is a to-do",
  finishRenewalTask: "a renewal is a to-do",
  syncRenewalTask: "a renewal is a to-do",
  releaseMemberTasks: "that member's own calendar is removed (T012), and nobody else gets anything",
  createUpcomingOccurrences: "a job: the calendar's own job follows within 5 minutes",
  alertUnassignedSoon: "a job that only notifies",
  sendDueReminders: "a job that only notifies",
};
/** Acts for a notification's button; its callers are checked in its place. */
const ACTS = "app/(app)/(shell)/notifications/act-core.ts";

function filesUnder(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}
const sources = filesUnder(APP)
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
  .map((path) => ({ path: relative(SRC, path), source: readFileSync(path, "utf8") }));

/** A file's functions: each from its first line to the next one's. */
const functionsOf = (source: string) =>
  source
    .split(/^(?=(?:export )?(?:async )?function )/m)
    .filter((part) => /^(export|async|function)/.test(part));
const calls = (names: string[], text: string) =>
  new RegExp(`\\b(${names.join("|")})\\(`).test(text);

describe("calendars follow every change", () => {
  it("every command of the tasks module is known here", () => {
    const index = readFileSync(join(SRC, "modules/tasks/index.ts"), "utf8");
    const exported = [...index.matchAll(/export \{([^}]*)\} from "\.\/commands\//g)]
      .flatMap(([, names]) => names!.split(","))
      .map((name) => name.trim())
      // Not types or constants.
      .filter((name) => /^[a-z]/.test(name) && !name.startsWith("type "));
    expect(exported.sort()).toEqual([...CHANGING, ...Object.keys(NOT_CHANGING)].sort());
  });

  it("013 AC-3.3 every action that changes a task or an event syncs the house's calendars", () => {
    const changing = sources.flatMap(({ path, source }) =>
      path === ACTS
        ? []
        : functionsOf(source)
            .filter((body) => calls(CHANGING, body))
            .map((body) => ({ path, source, body })),
    );
    expect(changing.length).toBeGreaterThanOrEqual(10);
    for (const { path, source, body } of changing) {
      const name = `${path}: ${body.split("(")[0]}`;
      // Itself, or through the file's own `change`, which does.
      const direct = calls(["afterTasksChange"], body);
      const change = functionsOf(source).find((each) => each.startsWith("async function change("));
      const through = calls(["change"], body) && change && calls(["afterTasksChange"], change);
      expect(direct || Boolean(through), name).toBe(true);
    }
    const shared = sources.find(({ path }) => path.endsWith("tasks/tasks-server.ts"))!;
    const after = functionsOf(shared.source).find((each) =>
      /function afterTasksChange/.test(each),
    )!;
    expect(calls(["syncHouseCalendarsAfterResponse"], after)).toBe(true);
  });

  it("013 AC-3.1 both callers of a notification's buttons sync them too", () => {
    const callers = sources.filter(
      ({ source }) =>
        /import \{[^}]*actOnNotification/.test(source) && calls(["actOnNotification"], source),
    );
    expect(callers.length).toBe(2);
    for (const { path, source } of callers) {
      const acting = source.indexOf("actOnNotification(");
      expect(source.indexOf("syncHouseCalendarsAfterResponse(", acting), path).toBeGreaterThan(-1);
    }
  });
});
