import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Spec 003 (AC-4.7; research R9): every place in the app that removes a
// member or lets one leave also ends their recurring income first, in the
// same transaction. identity can't call finance itself (finance already
// uses identity), so this check makes sure no caller forgets. Spec 007
// (AC-10.3; decision #76) adds tasks: their tasks go back to the open pool
// first too. Spec 008 (AC-6.1; research R10) adds notifications: their
// waiting notifications are dropped and their devices turned off. Spec 011
// (AC-6.3; research R11) adds google: Homi forgets their Google Drive. Spec 013
// (AC-6.2; research R9): their Google Calendar goes too, and so does everyone's
// when the house is deleted.

const APP = join(process.cwd(), "src/app");

function filesUnder(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

describe("removing a member", () => {
  it("003 AC-4.7 every caller of removeMember and leaveHouse ends the member's income first", () => {
    const callers = filesUnder(APP)
      .filter((path) => /\.(ts|tsx)$/.test(path) && !path.endsWith(".test.ts"))
      .map((path) => ({ path, source: readFileSync(path, "utf8") }))
      .filter(({ source }) => /\b(removeMember|leaveHouse)\(/.test(source));
    expect(callers.length).toBeGreaterThanOrEqual(2);
    for (const { path, source } of callers) {
      const call = source.search(/\b(removeMember|leaveHouse)\(/);
      const ending = source.indexOf("endIncomeOf(");
      expect(ending, path).toBeGreaterThan(-1);
      expect(ending, path).toBeLessThan(call);
    }
  });

  it("007 AC-10.3 every caller of removeMember and leaveHouse releases the member's tasks first", () => {
    const callers = filesUnder(APP)
      .filter((path) => /\.(ts|tsx)$/.test(path) && !path.endsWith(".test.ts"))
      .map((path) => ({ path, source: readFileSync(path, "utf8") }))
      .filter(({ source }) => /\b(removeMember|leaveHouse)\(/.test(source));
    expect(callers.length).toBeGreaterThanOrEqual(2);
    for (const { path, source } of callers) {
      const call = source.search(/\b(removeMember|leaveHouse)\(/);
      const releasing = source.indexOf("releaseMemberTasks(");
      expect(releasing, path).toBeGreaterThan(-1);
      expect(releasing, path).toBeLessThan(call);
    }
  });

  it("008 AC-6.1 every caller of removeMember and leaveHouse releases the member's notifications first", () => {
    const callers = filesUnder(APP)
      .filter((path) => /\.(ts|tsx)$/.test(path) && !path.endsWith(".test.ts"))
      .map((path) => ({ path, source: readFileSync(path, "utf8") }))
      .filter(({ source }) => /\b(removeMember|leaveHouse)\(/.test(source));
    expect(callers.length).toBeGreaterThanOrEqual(2);
    for (const { path, source } of callers) {
      const call = source.search(/\b(removeMember|leaveHouse)\(/);
      const releasing = source.search(/\breleaseMember\(/);
      expect(releasing, path).toBeGreaterThan(-1);
      expect(releasing, path).toBeLessThan(call);
    }
  });

  it("011 AC-6.3 every caller of removeMember and leaveHouse releases the member's Google access first", () => {
    const callers = filesUnder(APP)
      .filter((path) => /\.(ts|tsx)$/.test(path) && !path.endsWith(".test.ts"))
      .map((path) => ({ path, source: readFileSync(path, "utf8") }))
      .filter(({ source }) => /\b(removeMember|leaveHouse)\(/.test(source));
    expect(callers.length).toBeGreaterThanOrEqual(2);
    for (const { path, source } of callers) {
      const call = source.search(/\b(removeMember|leaveHouse)\(/);
      const releasing = source.indexOf("releaseDriveAccess(");
      expect(releasing, path).toBeGreaterThan(-1);
      expect(releasing, path).toBeLessThan(call);
    }
  });

  it("013 AC-6.2 every caller of deleteHouse releases the house's calendars first", () => {
    const callers = callersOf(/\bdeleteHouse\(/);
    expect(callers.length).toBeGreaterThanOrEqual(1);
    for (const { path, source } of callers) {
      const releasing = source.indexOf("releaseHouse(");
      expect(releasing, path).toBeGreaterThan(-1);
      expect(releasing, path).toBeLessThan(source.search(/\bdeleteHouse\(/));
    }
  });

  it("016 AC-5.5 every one of them disconnects Telegram first, in the same transaction", () => {
    const leaving = callersOf(/\b(removeMember|leaveHouse)\(/);
    expect(leaving.length).toBeGreaterThanOrEqual(2);
    for (const { path, source } of leaving) {
      const releasing = source.indexOf("releaseTelegram(tx");
      expect(releasing, path).toBeGreaterThan(-1);
      expect(releasing, path).toBeLessThan(source.search(/\b(removeMember|leaveHouse)\(/));
    }
    const deleting = callersOf(/\bdeleteHouse\(/);
    expect(deleting.length).toBeGreaterThanOrEqual(1);
    for (const { path, source } of deleting) {
      const releasing = source.indexOf("releaseTelegrams(tx)");
      expect(releasing, path).toBeGreaterThan(-1);
      expect(releasing, path).toBeLessThan(source.search(/\bdeleteHouse\(/));
    }
  });

  it("013 AC-6.2 each of them removes the Homi calendars from Google once it's done", () => {
    const callers = callersOf(/\b(removeMember|leaveHouse|deleteHouse)\(/);
    expect(callers.length).toBeGreaterThanOrEqual(3);
    for (const { path, source } of callers) {
      const call = source.search(/\b(removeMember|leaveHouse|deleteHouse)\(/);
      expect(source.indexOf("removeCalendarsAfterResponse();", call), path).toBeGreaterThan(call);
    }
  });
});

function callersOf(call: RegExp) {
  return filesUnder(APP)
    .filter((path) => /\.(ts|tsx)$/.test(path) && !path.endsWith(".test.ts"))
    .map((path) => ({ path, source: readFileSync(path, "utf8") }))
    .filter(({ source }) => call.test(source));
}
