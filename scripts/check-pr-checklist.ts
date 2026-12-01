/**
 * The "Manual test checklist" gate (constitution, principle IV and VII).
 *
 * A pull request may merge only when every box in its "How to test" section
 * is ticked, which shows the product owner ran those steps. GitHub doesn't let
 * authors approve their own pull requests, so this check stands in for that.
 *
 * Usage in CI: PR_BODY="<description>" node scripts/check-pr-checklist.ts
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { fileURLToPath } from "node:url";

export type ChecklistResult = { ok: true; ticked: number } | { ok: false; problems: string[] };

const SECTION_HEADING = /^##\s+How to test\b/i;
const ANY_LEVEL_2_HEADING = /^##\s+/;
const CHECKBOX = /^\s*[-*]\s+\[( |x|X)\]\s*(.*)$/;

export function checkChecklist(body: string | undefined | null): ChecklistResult {
  const lines = (body ?? "").replace(/\r\n/g, "\n").split("\n");

  const start = lines.findIndex((line) => SECTION_HEADING.test(line));
  if (start === -1) {
    return {
      ok: false,
      problems: [
        'The pull request has no "## How to test" section (see the pull request template).',
      ],
    };
  }

  const section: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (ANY_LEVEL_2_HEADING.test(line)) break;
    section.push(line);
  }

  // Ignore anything inside HTML comments (template hints).
  const visible = section
    .join("\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n");

  const boxes = visible
    .map((line) => CHECKBOX.exec(line))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => ({ ticked: match[1] !== " ", text: (match[2] ?? "").trim() }));

  if (boxes.length === 0) {
    return {
      ok: false,
      problems: ['The "How to test" section has no checklist items to tick.'],
    };
  }

  const unticked = boxes.filter((box) => !box.ticked);
  if (unticked.length > 0) {
    return {
      ok: false,
      problems: unticked.map((box) => `Not ticked yet: ${box.text || "(empty item)"}`),
    };
  }

  return { ok: true, ticked: boxes.length };
}

function main(): void {
  const result = checkChecklist(process.env.PR_BODY);
  if (result.ok) {
    console.log(`Manual test checklist complete: ${result.ticked} of ${result.ticked} ticked.`);
    return;
  }
  console.error("Manual test checklist is not complete:");
  for (const problem of result.problems) console.error(`  - ${problem}`);
  console.error('Run the "How to test" steps, tick each box in the description, then save it.');
  process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
