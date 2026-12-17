"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { subscribe } from "@/lib/notifications/browser";
import { Button, toast } from "@/ui";

import { turnOnThisDeviceAction } from "../../(shell)/notifications/device-actions";
import { canAllow, DeviceHelp, useDeviceState } from "../../(shell)/notifications/DeviceStatus";

/**
 * "Allow notifications" on the install step (spec 008, AC-1.2–AC-1.4): asks
 * the browser, saves this device, finishes the step and sends the test
 * notification, then home. Where it can't work (an iPhone in the browser,
 * notifications blocked) it says why and what to do instead, with no button.
 */
export function AllowNotifications({ publicKey }: { publicKey: string | undefined }) {
  const t = useTranslations("pushDevice");
  const errors = useTranslations("notificationsErrors");
  const router = useRouter();
  const state = useDeviceState();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);

  async function allow() {
    setBusy(true);
    try {
      const result = await subscribe(publicKey);
      if (result.kind === "denied") {
        setRefused(true);
        return;
      }
      if (result.kind === "failed") {
        toast({ message: t("failed"), tone: "danger" });
        return;
      }
      const saved = await turnOnThisDeviceAction(result.subscription, "setup");
      if (saved) {
        toast({ message: errors(saved.error.code), tone: "danger" });
        return;
      }
      toast({ message: t("on"), tone: "success" });
      router.push("/");
    } catch {
      toast({ message: t("failed"), tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  if (state === null) return null;
  const shown = refused ? { ...state, permission: "denied" as const } : state;
  if (!canAllow(shown)) return <DeviceHelp state={shown} />;
  return (
    <Button loading={busy} fullWidth onClick={() => void allow()}>
      {t("allow")}
    </Button>
  );
}
