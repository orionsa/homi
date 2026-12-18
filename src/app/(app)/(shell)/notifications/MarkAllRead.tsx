"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Button, CheckCheck, toast } from "@/ui";

import { markAllReadAction } from "./actions";

/** "Mark all as read" (spec 008, AC-2.5): no confirmation; the list and the bell refresh. */
export function MarkAllRead() {
  const t = useTranslations("notifications.list");
  const errors = useTranslations("notificationsErrors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="secondary"
      size="sm"
      icon={CheckCheck}
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await markAllReadAction();
          if (result.status === "ok") toast({ message: t("allRead"), tone: "success" });
          else toast({ message: errors(result.code), tone: "danger" });
          router.refresh();
        })
      }
    >
      {t("markAllRead")}
    </Button>
  );
}
