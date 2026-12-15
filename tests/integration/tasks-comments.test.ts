import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withUserTransaction } from "@/lib/db/transaction";
import {
  addComment,
  createTask,
  deleteComment,
  deleteTask,
  getTask,
  updateComment,
} from "@/modules/tasks";

import { Fixtures, requireSupabaseApi, type TestMember } from "./fixtures";

// Spec 007, T015: comments on tasks (AC-7.1, AC-7.2, AC-7.5 comments part;
// research R8, contracts/tasks-module.md).

const fixtures = new Fixtures();
let adult: TestMember;
let partner: TestMember;

const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
  withUserTransaction(member.user, step, fixtures.db);

beforeAll(async () => {
  requireSupabaseApi();
  adult = await fixtures.houseWithMember("Comments house");
  partner = await fixtures.memberWithLogin(adult.houseId, "adult", "Partner");
});

afterAll(() => fixtures.cleanUp());

describe("comments (AC-7.1, AC-7.2)", () => {
  it("007 AC-7.1 comments come oldest first with their author", async () => {
    const task = await as(adult, (tx) => createTask(tx, { title: "Fix the sink" }));
    await as(adult, (tx) =>
      addComment(tx, task, { body: "  Need a new washer, buying one tomorrow " }),
    );
    await as(partner, (tx) => addComment(tx, task, { body: "Thanks!" }));

    const { comments } = await as(partner, (tx) => getTask(tx, task));
    expect(comments.map(({ body }) => body)).toEqual([
      "Need a new washer, buying one tomorrow",
      "Thanks!",
    ]);
    expect(comments.map(({ author }) => author?.id)).toEqual([adult.memberId, partner.memberId]);
    expect(comments[0]).toMatchObject({ editedAt: null, mine: false });
    expect(comments[1]).toMatchObject({ editedAt: null, mine: true });
    expect(comments[0]!.author).toMatchObject({ name: expect.any(String), former: false });
    expect(comments[0]!.createdAt.getTime()).toBeLessThanOrEqual(comments[1]!.createdAt.getTime());
  });

  it("007 AC-7.1 a comment is 1 to 1,000 characters", async () => {
    const task = await as(adult, (tx) => createTask(tx, { title: "Lengths" }));
    await expect(as(adult, (tx) => addComment(tx, task, { body: "   " }))).rejects.toThrow();
    await expect(
      as(adult, (tx) => addComment(tx, task, { body: "a".repeat(1001) })),
    ).rejects.toThrow();
    await as(adult, (tx) => addComment(tx, task, { body: "a".repeat(1000) }));
    expect((await as(adult, (tx) => getTask(tx, task))).comments).toHaveLength(1);
  });

  it("007 AC-7.2 only the author edits or deletes a comment, and an edit is marked", async () => {
    const task = await as(adult, (tx) => createTask(tx, { title: "Edited" }));
    const mine = await as(adult, (tx) => addComment(tx, task, { body: "First thought" }));

    // The other adult can't change it, through the module or straight in the database.
    await expect(
      as(partner, (tx) => updateComment(tx, mine, { body: "Not yours" })),
    ).rejects.toMatchObject({ code: "not-author" });
    await expect(as(partner, (tx) => deleteComment(tx, mine))).rejects.toMatchObject({
      code: "not-author",
    });
    const changed = await as(partner, async (tx) => {
      const result =
        await sql`update tasks.comments set body = 'Not yours' where id = ${mine}`.execute(tx);
      return Number(result.numAffectedRows ?? 0);
    });
    expect(changed).toBe(0);

    // The same text changes nothing; new text is marked edited.
    await as(adult, (tx) => updateComment(tx, mine, { body: "First thought" }));
    expect((await as(adult, (tx) => getTask(tx, task))).comments[0]?.editedAt).toBeNull();
    await as(adult, (tx) => updateComment(tx, mine, { body: "Second thought" }));
    const [edited] = (await as(partner, (tx) => getTask(tx, task))).comments;
    expect(edited).toMatchObject({ body: "Second thought", editedAt: expect.any(Date) });

    await as(adult, (tx) => deleteComment(tx, mine));
    expect((await as(adult, (tx) => getTask(tx, task))).comments).toEqual([]);
    // Deleted means not found, even for the author.
    await expect(
      as(adult, (tx) => updateComment(tx, mine, { body: "Back" })),
    ).rejects.toMatchObject({ code: "not-found" });

    // Soft delete: the row stays, with who deleted it (audit).
    const { rows } = await sql<{ deleted_by: string | null }>`
      select deleted_by from tasks.comments where id = ${mine}`.execute(fixtures.db);
    expect(rows[0]?.deleted_by).toBe(adult.memberId);
  });

  it("a deleted task takes no comments, and its comments can't be changed", async () => {
    const task = await as(adult, (tx) => createTask(tx, { title: "Gone soon" }));
    const comment = await as(adult, (tx) => addComment(tx, task, { body: "Before" }));
    await as(adult, (tx) => deleteTask(tx, task));
    await expect(as(adult, (tx) => addComment(tx, task, { body: "After" }))).rejects.toMatchObject({
      code: "not-found",
    });
    await expect(
      as(adult, (tx) => updateComment(tx, comment, { body: "After" })),
    ).rejects.toMatchObject({ code: "not-found" });
  });

  it("a removed member's comments stay, labelled former member", async () => {
    const leaving = await fixtures.memberWithLogin(adult.houseId, "adult", "Leaving");
    const task = await as(adult, (tx) => createTask(tx, { title: "Who said it" }));
    await as(leaving, (tx) => addComment(tx, task, { body: "I'll be gone" }));
    await sql`update identity.members set removed_at = now(), removed_reason = 'removed' where id = ${leaving.memberId}`.execute(
      fixtures.db,
    );
    const [comment] = (await as(adult, (tx) => getTask(tx, task))).comments;
    expect(comment?.author).toMatchObject({ id: leaving.memberId, former: true });
  });
});

describe("only the house (AC-7.5)", () => {
  it("007 AC-7.5 another house can't read or write a task's comments", async () => {
    const other = await fixtures.houseWithMember("Next door");
    const task = await as(adult, (tx) => createTask(tx, { title: "Ours" }));
    const comment = await as(adult, (tx) => addComment(tx, task, { body: "Private" }));

    await expect(as(other, (tx) => getTask(tx, task))).rejects.toMatchObject({
      code: "not-found",
    });
    await expect(as(other, (tx) => addComment(tx, task, { body: "Hi" }))).rejects.toMatchObject({
      code: "not-found",
    });
    await expect(
      as(other, (tx) => updateComment(tx, comment, { body: "Hi" })),
    ).rejects.toMatchObject({ code: "not-found" });
    await expect(as(other, (tx) => deleteComment(tx, comment))).rejects.toMatchObject({
      code: "not-found",
    });

    // Straight in the database, row-level security shows them nothing.
    const seen = await as(other, async (tx) => {
      const { rows } = await sql<{ count: string }>`
        select count(*) as count from tasks.comments where id = ${comment}`.execute(tx);
      return Number(rows[0]?.count);
    });
    expect(seen).toBe(0);
  });
});
