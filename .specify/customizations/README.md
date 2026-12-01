# Homi's Spec Kit customizations

Spec Kit (1.4.5) is used as installed, with two project-specific changes. Both make every task list its blockers, the acceptance criteria it covers, its tests and its manual test steps, and make tests required (constitution, principle IV).

| Change | Where | Survives `specify` upgrades? |
| --- | --- | --- |
| Task template | `.specify/templates/overrides/tasks-template.md` | Yes. Spec Kit always prefers a file in `overrides/` over its own `tasks-template.md`, which stays untouched. |
| Task-generation skill | `.claude/skills/speckit-tasks/SKILL.md`, recorded as `speckit-tasks-skill.patch` in this folder | No. Skills have no override mechanism, so an upgrade may replace the file. |

## After upgrading Spec Kit

1. Check whether the skill still contains the Homi rules:

   ```bash
   grep -c "Homi project rule" .claude/skills/speckit-tasks/SKILL.md
   ```

2. If the count is `0`, reapply the patch from the repository root:

   ```bash
   git apply .specify/customizations/speckit-tasks-skill.patch
   ```

3. If the patch no longer applies (the upstream skill changed), re-add the two "Homi project rule" paragraphs by hand at the start of "Task Generation Rules", using the patch as reference, and regenerate the patch.

4. Compare the new upstream `tasks-template.md` with our override and carry over any useful upstream improvements.
