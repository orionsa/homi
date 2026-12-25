"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  Avatar,
  Button,
  Dialog,
  ListSection,
  Pencil,
  Text,
  TextArea,
  toast,
  Trash2,
  useDesign,
  UserText,
} from "@/ui";
import type { MemberColor } from "@/ui";

import { addCommentAction, deleteCommentAction, updateCommentAction } from "../actions";
import { TaskErrorText } from "../TaskError";
import type { TaskFormError } from "../tasks-server";

/** A comment as the page hands it over: the author's name and when, already in the person's language. */
export type CommentView = {
  id: string;
  authorName: string;
  authorColor: MemberColor;
  authorPhotoUrl?: string;
  /** "15/12/2026 16:05", in the house's time zone. */
  when: string;
  body: string;
  edited: boolean;
  mine: boolean;
};

/** data-model.md `comments.body`: up to 1,000 characters (AC-7.1). */
const MAX_LENGTH = 1000;

/**
 * A task's comments (spec 007, AC-7.1, AC-7.2): oldest first, each with its
 * author's photo, name and when it was written, "edited" where it was; a box
 * to add one; Edit and Delete on the person's own comments only. Deleting
 * asks first, since there's no "Undo" for a comment (research R8).
 */
export function Comments({ taskId, comments }: { taskId: string; comments: CommentView[] }) {
  const t = useTranslations("tasks.comments");
  const inNewLook = useDesign().kind === "look";
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<TaskFormError | null>(null);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  function run(
    step: () => Promise<{ error: TaskFormError } | null>,
    done: string,
    after: () => void,
  ) {
    startTransition(async () => {
      const result = await step();
      setError(result?.error ?? null);
      if (!result) {
        toast({ message: done, tone: "success" });
        after();
      }
      router.refresh();
    });
  }

  return (
    <ListSection title={t("title")} id="task-comments" gap="md">
      {comments.length === 0 ? <Text tone="muted">{t("empty")}</Text> : null}
      {comments.length > 0 ? (
        <ul className="flex flex-col gap-4">
          {comments.map((comment) => (
            <li key={comment.id} className="flex items-start gap-3" data-testid="task-comment">
              <span aria-hidden="true">
                <Avatar
                  name={comment.authorName}
                  color={comment.authorColor}
                  photoUrl={comment.authorPhotoUrl}
                  size="sm"
                />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Text variant="caption" tone="muted">
                  <UserText>{comment.authorName}</UserText> · <bdi dir="ltr">{comment.when}</bdi>
                  {comment.edited ? ` · ${t("edited")}` : null}
                </Text>
                {editing?.id === comment.id ? (
                  <div className="flex flex-col gap-2">
                    <TextArea
                      label={t("editLabel")}
                      value={editing.body}
                      onChange={(event) => setEditing({ id: comment.id, body: event.target.value })}
                      maxLength={MAX_LENGTH}
                      rows={3}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        loading={pending}
                        onClick={() =>
                          run(
                            () => updateCommentAction(taskId, comment.id, editing.body),
                            t("saved"),
                            () => setEditing(null),
                          )
                        }
                      >
                        {t("save")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        {t("cancel")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Text>
                    <span className="whitespace-pre-line break-words">
                      <UserText>{comment.body}</UserText>
                    </span>
                  </Text>
                )}
                {comment.mine && editing?.id !== comment.id ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={Pencil}
                      onClick={() => setEditing({ id: comment.id, body: comment.body })}
                    >
                      {t("edit")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={Trash2}
                      onClick={() => setDeleting(comment.id)}
                    >
                      {t("delete")}
                    </Button>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <TaskErrorText error={error} />
      <div className="flex flex-col gap-2">
        <TextArea
          label={t("label")}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={MAX_LENGTH}
          rows={2}
        />
        <div>
          <Button
            // While a comment is being edited its "Save" is the card's one solid button (spec 012, AC-4.1).
            variant={inNewLook && editing !== null ? "secondary" : "primary"}
            loading={pending && editing === null && deleting === null}
            disabled={draft.trim() === ""}
            onClick={() =>
              run(
                () => addCommentAction(taskId, draft),
                t("added"),
                () => setDraft(""),
              )
            }
          >
            {t("send")}
          </Button>
        </div>
      </div>
      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t("deleteTitle")}
        confirmLabel={t("deleteConfirm")}
        cancelLabel={t("cancel")}
        tone="danger"
        onConfirm={() => {
          const id = deleting;
          if (!id) return;
          run(
            () => deleteCommentAction(taskId, id),
            t("deleted"),
            () => setDeleting(null),
          );
        }}
      />
    </ListSection>
  );
}
