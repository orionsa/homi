"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { isolate } from "@/lib/format";
import { Button, Card, Text } from "@/ui";

import { setGoingAction } from "./lists/[id]/actions";
import { useNotSaved } from "./lists/[id]/not-saved";

/**
 * "I'm going shopping" (spec 005, AC-6.1, AC-6.2; research R8). Nobody going:
 * the button (where `offer`). Someone else going: "<first name> is going
 * shopping". The caller going: "You're going shopping" with "Not going after
 * all"; never as news to them. `listName` adds which list (on the home screen).
 */
export function GoingSign({
  listId,
  tripId,
  shopper,
  listName,
  href,
  offer = false,
}: {
  listId: string;
  tripId: string;
  /** Who is going: their first name, and whether it's the caller. */
  shopper: { firstName: string; isMe: boolean } | null;
  listName?: string;
  /** Where the sign leads (the list, from the home screen). */
  href?: string;
  /** Show "I'm going shopping" when nobody is going. */
  offer?: boolean;
}) {
  const t = useTranslations("shopping.going");
  const router = useRouter();
  const notSaved = useNotSaved();
  const [saving, setSaving] = useState(false);

  async function save(going: boolean) {
    setSaving(true);
    try {
      const result = await setGoingAction(listId, tripId, going);
      if (result) notSaved(() => void save(going), result.error.code);
      else router.refresh();
    } catch {
      notSaved(() => void save(going));
    }
    setSaving(false);
  }

  if (!shopper) {
    if (!offer) return null;
    return (
      <Button variant="secondary" loading={saving} onClick={() => void save(true)}>
        {t("go")}
      </Button>
    );
  }

  const list = listName ? isolate(listName) : undefined;
  const words = shopper.isMe
    ? list
      ? t("meTo", { list })
      : t("me")
    : list
      ? t("otherTo", { name: isolate(shopper.firstName), list })
      : t("other", { name: isolate(shopper.firstName) });

  return (
    <Card {...(href && !shopper.isMe ? { onPress: () => router.push(href) } : {})}>
      <div className="flex flex-wrap items-center justify-between gap-2" role="status">
        <Text>{words}</Text>
        {shopper.isMe ? (
          <Button variant="ghost" size="sm" loading={saving} onClick={() => void save(false)}>
            {t("cancel")}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
