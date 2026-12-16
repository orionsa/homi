---
name: "batch-tasks"
description: "Build the next batch of tasks from the current spec's tasks.md as one pull request into main: as many ready tasks as fit in one review, with one combined How to test. Use only when the product owner calls /batch-tasks."
argument-hint: "Optional: a spec folder (specs/007-x) or the first task id; otherwise the next unticked task of the newest spec"
user-invocable: true
disable-model-invocation: true
---

# batch-tasks

Builds the next tasks of a spec as **one pull request into `main`**, so the product owner reviews and tests them together (constitution, Development Workflow, step 4 "Batches"; decision #72). Everything in `CLAUDE.md` still applies: this skill changes how many tasks go in one pull request, nothing else. **Claude never merges it.**

## User input

```text
$ARGUMENTS
```

## 1. Start from a merged `main`

1. Find the last batch or task pull request (`gh pr list --state all --limit 5`). If one is still open, stop and say so: the next batch starts only after it is merged. Check with `gh pr view <number> --json state`, even if told it's merged.
2. `git checkout main && git pull --ff-only`.

## 2. Choose the batch

1. **The spec**: the folder in the input, or the newest `specs/<feature>/tasks.md` with unticked tasks. Read its spec, plan, research and contracts as each task cites them.
2. **The first task**: the input's task id, or the first unticked task (`- [ ]`) in order.
3. **Add tasks in order** while each next task passes every test below. Stop at the first one that doesn't; it starts the next batch.
   - **Ready**: everything it's blocked by is merged or earlier in this batch.
   - **Nothing from the owner first**: it doesn't need a product decision the documents don't settle, or an action only the owner can do (a Supabase or Google setting, a switch, an account, a secret). Ask about it instead of starting it.
   - **Reviewable in one sitting**: the batch's combined manual checklist stays at **about 40 checks or fewer**, the size `/check-list` shows in one round. Count each task's "How to test manually" steps.
   - **Not the release**: a task that turns a feature on in production, or is the spec's last check before release, goes in a pull request of its own.
4. A single task that passes the first two tests is always a batch, even if it is bigger than 40 checks.
5. **Tell the owner the batch before writing code**: the task ids and titles, and why it stops where it does (in one line). Then go on without waiting, unless something in step 3 needs their answer.

## 3. Build it

- **Branch**: `<feature>/<first>-<last>` (for example `007-tasks/T003-T007`), or `<feature>/<task>` for one task.
- **One task at a time, in order**, each following `CLAUDE.md`'s per-task routine steps 3 to 8: read its block, implement it with its tests (each criterion's test named with its id), update docs, tick it in `tasks.md`, and make **one commit per task** whose message starts with its id. Run `npm run check` before each commit.
- A task that turns out to need the owner (step 2.3) stops the batch there: finish and commit the tasks before it, and say why in the pull request.
- **Independent review** before opening: a fresh agent with no memory of the work, given the whole diff, the tasks, the spec and the constitution. Fix what it finds, or explain each remaining point in the pull request.

## 4. Open the pull request

Push and open it with `gh pr create`, using the template:

- **Title**: `<feature>: T003–T007, <a few words>`.
- **What changed and why**: one short section per task (its id and title, then plain language), then anything decided along the way.
- **How to test**: one combined checklist for the whole batch, in the order a person does it, grouped by area, earlier steps setting up later ones. Every checkbox must be tickable before merge; after-merge steps get no checkbox. Say that a preview link is needed. A step that needs a real phone or the installed app goes in `docs/pre-production-checks.md` instead, named in "How to test" without a checkbox (CLAUDE.md, "Phone-only checks").
- **Checklist**: tick what's true, with a short note for items that don't apply.
- **Independent review**: what it found and what was done.

After opening it, check its status once (no polling), and report what's done, what isn't verified, and what the owner needs to do. Offer `/check-list` for the owner's manual tests.

## 5. When the owner's results arrive

Fix failures on the same branch, one commit per fix that starts with the task id it belongs to, and update the pull request. A fix that is a new piece of work, or that the owner wants later, becomes a new task in `tasks.md` for the next batch.
