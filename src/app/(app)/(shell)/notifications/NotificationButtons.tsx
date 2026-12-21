"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Button, toast } from "@/ui";

import { actFromListAction } from "./actions";

/** A button's name in `notifications.actions`. */
type Action =
  | "accept"
  | "decline"
  | "take"
  | "done"
  | "paid"
  | "open_list"
  | "enter_amount"
  | "snooze_day"
  | "snooze_week";

/** These open the notification's page instead of acting (research R7). */
const OPENING: readonly Action[] = ["open_list", "enter_amount"];

/**
 * The buttons of a notification in the list that still apply (spec 008,
 * AC-2.7, AC-3.8): each does what the same button does in the app; if it no
 * longer applies by the time it's pressed, nothing changes and Homi says
 * what happened. "Open list" and "Enter amount" open the page.
 */
export function NotificationButtons({
  id,
  actions,
  href,
}: {
  id: string;
  actions: readonly Action[];
  /** The notification's page, for the opening buttons. */
  href: string;
}) {
  const t = useTranslations("notifications.actions");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-wrap gap-2 ps-6 pb-2" data-testid="notification-buttons">
      {actions.map((action) =>
        OPENING.includes(action) ? (
          <Button key={action} href={href} variant="secondary" size="sm">
            {t(action)}
          </Button>
        ) : (
          <Button
            key={action}
            variant={action === "decline" ? "secondary" : "primary"}
            size="sm"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await actFromListAction(id, action);
                if (result.message) {
                  toast({
                    message: result.message,
                    tone: result.status === "done" ? "success" : "warning",
                  });
                }
                router.refresh();
              })
            }
          >
            {t(action)}
          </Button>
        ),
      )}
    </div>
  );
}
