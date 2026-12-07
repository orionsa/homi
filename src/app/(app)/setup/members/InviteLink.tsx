"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Button, Card, Link2, Share2, Text, toast } from "@/ui";

import { createInviteAction, type InviteState } from "./actions";

/**
 * Making an invite link and sending it (spec 002, AC-3.1, AC-1.5): the
 * phone's share sheet where there is one (WhatsApp and others), and "Copy
 * link" always. Each press makes a new link; each link lets one person in.
 */
export function InviteLink() {
  const t = useTranslations("setup.members");
  const errors = useTranslations("identityErrors");
  const [state, setState] = useState<InviteState>(null);
  const [pending, startTransition] = useTransition();
  const link = state && "link" in state ? state.link : null;
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const share = async () => {
    if (!link) return;
    try {
      await navigator.share({ text: t("shareText", { link }) });
    } catch {
      // Closing the share sheet isn't a problem.
    }
  };
  const copy = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    toast({ message: t("copied"), tone: "success" });
  };

  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="secondary"
        loading={pending}
        icon={Link2}
        onClick={() => startTransition(async () => setState(await createInviteAction()))}
      >
        {t("createInvite")}
      </Button>
      {link ? (
        <Card padding="sm">
          <div className="flex flex-col gap-2">
            <Text variant="caption" tone="muted">
              {t("linkLabel")}
            </Text>
            <p className="text-start text-caption break-all text-foreground">
              <bdi dir="ltr" data-testid="invite-link">
                {link}
              </bdi>
            </p>
            <div className="flex flex-wrap gap-2">
              {canShare ? (
                <Button icon={Share2} onClick={() => void share()}>
                  {t("share")}
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => void copy()}>
                {t("copy")}
              </Button>
            </div>
          </div>
        </Card>
      ) : null}
      {state && "error" in state ? (
        <div role="alert">
          <Text tone="danger">{errors(state.error)}</Text>
        </div>
      ) : null}
    </div>
  );
}
