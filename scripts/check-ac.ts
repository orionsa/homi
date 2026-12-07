/**
 * Acceptance coverage (constitution IV; spec 001, T038: SC-008).
 *
 * Every acceptance criterion in a spec (`**AC-x.y**` in specs/<feature>/spec.md)
 * must appear in the name of at least one automated test, or be a manual-only
 * exception declared in that feature's tasks.md with its reason. This lists
 * the exceptions and any criterion that is neither, and fails if there's one.
 *
 * What counts as a test name:
 * - unit, integration and end-to-end tests (`*.test.ts`, `*.spec.ts`, …): the
 *   name given to `it(…)`, `test(…)`, `describe(…)`, `test.describe(…)` and
 *   `it.each(…)(…)`; skipped tests (`.skip`, `.todo`, `.fixme`) don't count;
 * - database tests (supabase/tests/*.sql): descriptions starting with an id,
 *   such as 'AC-5.4 every household table follows the conventions' or
 *   '002 AC-6.1 an adult can't change a role';
 * - CI checks: the `name:` of a step or job in .github/workflows/.
 * Comments don't count, so mentioning an id in the code isn't enough.
 *
 * A manual-only exception is a line in tasks.md starting
 * `- **Manual-only exception (constitution IV)**:` that names the criterion
 * and says why it can't be automated. An exception naming a criterion that
 * isn't in the spec fails the check, so stale ones get noticed.
 *
 * Criterion ids are numbered within each spec, so spec 002 has its own AC-1.1.
 * Test names tell them apart with the spec number first: "002 AC-1.1 …"
 * counts for spec 002 only, and a bare "AC-1.1 …" for spec 001 only (spec 002,
 * research R13; decision #54).
 *
 * Coverage grows task by task. A spec is checked only once it has a tasks.md
 * (decision #53). Then a criterion must have a test once a ticked task
 * (`- [x] T…`) lists it on its **Covers** line, and every criterion once all
 * the spec's tasks are ticked. Criteria no ticked task covers yet are reported
 * as "not built yet" without failing.
 *
 * Usage: npm run check:ac
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const AC_ID = /AC-\d+\.\d+/g;
export const EXCEPTION_LABEL = "**Manual-only exception (constitution IV)**:";

/** Where tests live; node_modules and git's own files are skipped. */
export const TEST_FOLDERS = [
  "src",
  "tests",
  "scripts",
  "eslint-rules",
  "supabase/tests",
  ".github/workflows",
];

/** An id with an optional spec number before it: "002 AC-1.1" or "AC-1.1". */
const SPEC_AND_ID = /(?:\b(\d{3}) )?(AC-\d+\.\d+)/g;

/** The spec a test name's bare ids belong to: the first spec, written before numbers were added. */
export const FIRST_SPEC = "001";

/**
 * The test names, keeping only the ids that belong to `spec` (for example
 * "002"): each name becomes those ids, separated by spaces.
 */
export function namesForSpec(names: string[], spec: string): string[] {
  return names.map((name) =>
    [...name.matchAll(SPEC_AND_ID)]
      .filter((match) => (match[1] ?? FIRST_SPEC) === spec)
      .map((match) => match[2])
      .join(" "),
  );
}

/**
 * Which criteria must have a test so far, from a spec's tasks.md: the ids on
 * the **Covers** line of every ticked task, or `"all"` once every task is ticked.
 */
export function requiredCriteria(tasks: string): Set<string> | "all" {
  const covered = new Set<string>();
  let ticked = 0;
  let total = 0;
  let inTickedTask = false;
  for (const line of tasks.split("\n")) {
    const task = /^- \[([ xX])\] T\d+/.exec(line);
    if (task) {
      total += 1;
      inTickedTask = task[1] !== " ";
      if (inTickedTask) ticked += 1;
      continue;
    }
    if (inTickedTask && /^\s+- \*\*Covers\*\*:/.test(line)) {
      for (const id of line.match(AC_ID) ?? []) covered.add(id);
    }
  }
  return total > 0 && ticked === total ? "all" : covered;
}

/** The criteria a spec defines, in order: every `**AC-x.y**`. */
export function specCriteria(spec: string): string[] {
  const ids = [...spec.matchAll(/\*\*(AC-\d+\.\d+)\*\*/g)].map((match) => match[1] ?? "");
  return [...new Set(ids)];
}

/** A string literal in quotes "…", '…' or `…`; group 2 is its text. */
const LITERAL = String.raw`(["'\x60])((?:\\.|(?!\1)[^\\])*)\1`;
/** `it(`, `test(`, `describe(`, `test.describe(`, `it.only(`… then the name. */
const TEST_CALL = new RegExp(
  String.raw`\b(?:it|test|describe)(?:\.(?:only|concurrent|sequential|serial|parallel|describe))*\(\s*` +
    LITERAL,
  "g",
);
/** `it.each([...])(` then the name: the table ends with `])`. */
const EACH_CALL = new RegExp(String.raw`\]\s*\)\s*\(\s*` + LITERAL, "g");

/** The test names in one file, by its kind; an empty list for other files. */
export function testNames(path: string, text: string): string[] {
  if (/\.(test|spec)\.(ts|tsx|js|mjs)$/.test(path)) {
    const code = text.replace(/^\s*\/\/.*$/gm, "");
    return [...code.matchAll(TEST_CALL), ...code.matchAll(EACH_CALL)].map(
      (match) => match[2] ?? "",
    );
  }
  if (/supabase\/tests\/.*\.sql$/.test(path)) {
    return [...text.matchAll(/'((?:\d{3} )?AC-\d+\.\d+(?:[^']|'')*)'/g)].map(
      (match) => match[1] ?? "",
    );
  }
  if (/\.github\/workflows\/.*\.ya?ml$/.test(path)) {
    return [...text.matchAll(/^\s*(?:-\s+)?name:\s*(.+)$/gm)].map((match) => match[1] ?? "");
  }
  return [];
}

/** The manual-only exceptions declared in a tasks.md: criterion → reason. */
export function manualExceptions(tasks: string): Map<string, string> {
  const exceptions = new Map<string, string>();
  for (const line of tasks.split("\n")) {
    const start = line.indexOf(EXCEPTION_LABEL);
    if (start === -1) continue;
    const reason = line.slice(start + EXCEPTION_LABEL.length).trim();
    for (const id of reason.match(AC_ID) ?? []) exceptions.set(id, reason);
  }
  return exceptions;
}

export type Coverage = {
  /** Criteria named by at least one test. */
  tested: string[];
  /** Exceptions, and whether the criterion also has a test. */
  exceptions: { id: string; reason: string; alsoTested: boolean }[];
  /** Required criteria neither tested nor an exception: these fail the check. */
  uncovered: string[];
  /** Criteria neither tested nor an exception that no ticked task covers yet. */
  notBuilt: string[];
  /** Exceptions for criteria the spec doesn't have: these fail the check too. */
  unknownExceptions: string[];
};

/**
 * Which criteria are covered, given the test names (already narrowed to this
 * spec), the exceptions, and which criteria must be covered so far.
 */
export function coverage(
  criteria: string[],
  names: string[],
  exceptions: Map<string, string>,
  required: Set<string> | "all" = "all",
): Coverage {
  const named = new Set(names.flatMap((name) => name.match(AC_ID) ?? []));
  const isRequired = (id: string) => required === "all" || required.has(id);
  const missing = criteria.filter((id) => !named.has(id) && !exceptions.has(id));
  return {
    tested: criteria.filter((id) => named.has(id)),
    exceptions: criteria
      .filter((id) => exceptions.has(id))
      .map((id) => ({ id, reason: exceptions.get(id) ?? "", alsoTested: named.has(id) })),
    uncovered: missing.filter(isRequired),
    notBuilt: missing.filter((id) => !isRequired(id)),
    unknownExceptions: [...exceptions.keys()].filter((id) => !criteria.includes(id)),
  };
}

/** The report for one spec; `ok` is false if anything fails the check. */
export function report(
  spec: string,
  criteria: string[],
  result: Coverage,
): { ok: boolean; text: string } {
  const lines = [
    `${spec}: ${criteria.length} acceptance criteria, ${result.tested.length} named in automated tests.`,
  ];
  for (const exception of result.exceptions) {
    const tested = exception.alsoTested ? " (it also has an automated check)" : "";
    lines.push(`  Manual-only exception ${exception.id}${tested}: ${exception.reason}`);
  }
  for (const id of result.uncovered) {
    lines.push(`  Not covered: ${id} is in no test name and isn't a manual-only exception.`);
  }
  if (result.notBuilt.length > 0) {
    lines.push(
      `  Not built yet (no ticked task covers them, so not required): ${result.notBuilt.join(", ")}.`,
    );
  }
  for (const id of result.unknownExceptions) {
    lines.push(`  Unknown exception: ${id} is declared in tasks.md but isn't in the spec.`);
  }
  const ok = result.uncovered.length === 0 && result.unknownExceptions.length === 0;
  lines.push(
    !ok
      ? "  Add a test whose name starts with each id above."
      : result.notBuilt.length > 0
        ? "  Every criterion built so far is covered."
        : "  Every criterion is covered.",
  );
  return { ok, text: lines.join("\n") };
}

/**
 * The spec folders under `root` (each with a spec.md), and whether each is
 * checked: only once it has a tasks.md, because before that nothing is built.
 */
export function specFolders(root: string): { folder: string; checked: boolean }[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, "spec.md")))
    .map((entry) => join(root, entry.name))
    .sort()
    .map((folder) => ({ folder, checked: existsSync(join(folder, "tasks.md")) }));
}

/** Every test file's path under the test folders. */
function testFiles(): string[] {
  const files: string[] = [];
  const walk = (folder: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && entry.name !== ".git") walk(path);
      } else {
        files.push(path);
      }
    }
  };
  for (const folder of TEST_FOLDERS) if (existsSync(folder)) walk(folder);
  return files;
}

function main(): void {
  const names = testFiles().flatMap((path) => testNames(path, readFileSync(path, "utf8")));
  let ok = true;
  for (const { folder, checked } of specFolders("specs")) {
    if (!checked) {
      console.log(`${join(folder, "spec.md")}: no tasks.md yet, so nothing is built; not checked.`);
      continue;
    }
    const criteria = specCriteria(readFileSync(join(folder, "spec.md"), "utf8"));
    const tasks = readFileSync(join(folder, "tasks.md"), "utf8");
    const spec = basename(folder).slice(0, 3);
    const result = report(
      relative(".", join(folder, "spec.md")),
      criteria,
      coverage(
        criteria,
        namesForSpec(names, spec),
        manualExceptions(tasks),
        requiredCriteria(tasks),
      ),
    );
    console.log(result.text);
    ok &&= result.ok;
  }
  if (!ok) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
