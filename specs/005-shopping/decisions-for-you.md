# Decisions for you: Shopping lists

Small choices Claude made alone during spec 005, because the documents leave them open (constitution 2.2.0, "Trial: phase branches"). Anything about product behaviour, security, privacy, other houses, existing data, or a new dependency or service is asked, not decided here.

Read this before testing the phase pull request. Each entry says what was chosen, why, and how to change it. To change one, say so in the phase pull request or in chat.

| Date | Task | What I chose | Why | How to change it |
| --- | --- | --- | --- | --- |
| 2026-12-12 | T001 | **21 tasks**, in the plan's build order. Most stories have a module task and a screens task. | The same shape as money, which kept each pull request reviewable. | Ask to merge or split tasks; `tasks.md` is updated in a pull request into the phase branch. |
| 2026-12-12 | T001 | **The live-update triggers and policy go in their own migration (0015)**, not in 0014 with the tables as data-model.md says. | 0014 is merged and applied to the test database (homi-test) before the live-update proof (T003). A migration that's already applied is never edited, so the second part needs its own file. Nothing changes in behaviour. | Nothing to change; it's only how the SQL is split. |
| 2026-12-12 | T001 | **T003 (the live-update proof) waits for you** to turn off Realtime's "Allow public access" on both Supabase projects. Meanwhile I build the tasks that don't need it (T004–T008, T010, T011, T014). | The plan's owner actions say the switch is off before that proof is merged. | When you've flipped it, tell me in chat. |
| 2026-12-12 | T001 | **Both test houses get their Supermarket list in T002; House A's full seeded data (regular items, trips, quick list, Pharmacy) comes in the last task (T020)**, as the plan says. Until then, browser checks add their own items. | The empty Supermarket list is needed from the first screen on; the full data is one seed change, written once everything it seeds exists. | Ask for it earlier if you want to look at the preview mid-phase. |
| 2026-12-12 | T001 | **Lists are reordered with up and down buttons**, not by dragging (T015). | Buttons work with a keyboard and a screen reader, need no new package, and money's categories already reorder this way. The spec only says "reordered". | Ask for drag and drop; it would need a decision (a package, or our own code). |
