import { describe, expect, it } from "vitest";

import {
  compareCounts,
  copyRowCounts,
  countQuery,
  formatReport,
  parseCounts,
} from "./verify-restore.ts";

// A small data.sql in the shape `supabase db dump --data-only --use-copy`
// writes, with made-up rows.
const DATA_SQL = [
  "SET session_replication_role = replica;",
  "",
  'COPY "auth"."users" ("id", "email") FROM stdin;',
  "11111111-1111-1111-1111-111111111111\tone@example.test",
  "22222222-2222-2222-2222-222222222222\ttwo@example.test",
  "\\.",
  "",
  'COPY "identity"."houses" ("id", "name") FROM stdin;',
  "33333333-3333-3333-3333-333333333333\tA house with a line\\nbreak",
  "\\.",
  "",
  'COPY "platform"."job_runs" ("job") FROM stdin;',
  "\\.",
  "",
  "RESET ALL;",
].join("\n");

const COPY = new Map([
  ['"auth"."users"', 2],
  ['"identity"."houses"', 1],
  ['"platform"."job_runs"', 0],
]);

describe("copyRowCounts", () => {
  it("counts each table's rows in the copy, including empty tables", () => {
    expect(copyRowCounts(DATA_SQL)).toEqual(COPY);
  });

  it("refuses a copy that's cut short", () => {
    const cut = DATA_SQL.slice(0, DATA_SQL.indexOf('COPY "identity"') + 60);
    expect(() => copyRowCounts(cut)).toThrow(/cut short/);
  });
});

describe("countQuery and parseCounts", () => {
  it("count every table in one query and read the answer back", () => {
    expect(countQuery(['"auth"."users"', '"identity"."houses"'])).toBe(
      `select '"auth"."users"', count(*) from "auth"."users"\nunion all\n` +
        `select '"identity"."houses"', count(*) from "identity"."houses";`,
    );
    expect(parseCounts('"auth"."users"|2\n"identity"."houses"|1\n')).toEqual(
      new Map([
        ['"auth"."users"', 2],
        ['"identity"."houses"', 1],
      ]),
    );
  });
});

describe("compareCounts", () => {
  it("AC-6.3 restore matches source row counts", () => {
    const { rows, problems } = compareCounts(COPY, new Map(COPY), new Map(COPY));
    expect(problems).toEqual([]);
    expect(rows.map((row) => row.table)).toEqual([
      '"auth"."users"',
      '"identity"."houses"',
      '"platform"."job_runs"',
    ]);
  });

  it("AC-6.3 fails when the restore lost rows or a table", () => {
    const restored = new Map(COPY);
    restored.set('"auth"."users"', 1);
    restored.delete('"identity"."houses"');
    expect(compareCounts(COPY, restored).problems).toEqual([
      '"auth"."users": 2 rows in the copy, 1 restored.',
      '"identity"."houses": 1 rows in the copy, no table restored.',
    ]);
  });

  it("AC-6.3 fails when the source has rows the copy doesn't", () => {
    const source = new Map(COPY);
    source.set('"identity"."houses"', 2);
    expect(compareCounts(COPY, new Map(COPY), source).problems).toEqual([
      '"identity"."houses": 2 rows in the source, 1 restored.',
    ]);
  });
});

describe("formatReport", () => {
  it("shows names and counts only, and the verdict", () => {
    const { rows, problems } = compareCounts(COPY, new Map(COPY), new Map(COPY));
    const report = formatReport(rows, problems, true);
    expect(report).toContain("Table                  In the copy  Restored  Source");
    expect(report).toContain('"auth"."users"                   2         2       2');
    expect(report).toContain("AC-6.3 restore matches source row counts: 3 tables, 3 rows.");
    expect(report).not.toContain("example.test");
  });

  it("says when only the copy was compared", () => {
    const { rows, problems } = compareCounts(COPY, new Map(COPY));
    expect(formatReport(rows, problems, false)).toContain("AC-6.3 restore matches copy row counts");
  });
});
