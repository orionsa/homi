"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { subscribe, unsubscribe } from "@/lib/notifications/browser";
import { Button, Text, toast } from "@/ui";

import {
  sendTestAction,
  turnOffThisDeviceAction,
  turnOnThisDeviceAction,
} from "../../notifications/device-actions";
import { canAllow, DeviceHelp, useDeviceState } from "../../notifications/DeviceStatus";

/**
 * This device in personal settings (spec 008, AC-1.2, AC-1.4, AC-1.6):
 * whether it gets notifications, turning it on or off, "Send a test", and
 * how many of the person's devices get them.
 */
export function ThisDevice({
  on,
  deviceCount,
  publicKey,
}: {
  /** Whether this browser's saved device is on (the `homi_device` cookie). */
  on: boolean;
  deviceCount: number;
  publicKey: string | undefined;
}) {
  const t = useTranslations("pushDevice");
  const errors = useTranslations("notificationsErrors");
  const router = useRouter();
  const state = useDeviceState();
  const [busy, setBusy] = useState<"on" | "off" | "test" | null>(null);
  const [refused, setRefused] = useState(false);

  async function run(kind: "on" | "off" | "test", step: () => Promise<boolean>) {
    setBusy(kind);
    try {
      if (await step()) router.refresh();
    } catch {
      toast({ message: t("failed"), tone: "danger" });
    } finally {
      setBusy(null);
    }
  }

  const turnOn = () =>
    run("on", async () => {
      const result = await subscribe(publicKey);
      if (result.kind === "denied") {
        setRefused(true);
        return false;
      }
      if (result.kind === "failed") {
        toast({ message: t("failed"), tone: "danger" });
        return false;
      }
      const saved = await turnOnThisDeviceAction(result.subscription, "profile");
      if (saved) {
        toast({ message: errors(saved.error.code), tone: "danger" });
        return false;
      }
      toast({ message: t("on"), tone: "success" });
      return true;
    });

  const turnOff = () =>
    run("off", async () => {
      const result = await turnOffThisDeviceAction();
      if (result) {
        toast({ message: errors(result.error.code), tone: "danger" });
        return false;
      }
      await unsubscribe();
      toast({ message: t("turnedOff"), tone: "success" });
      return true;
    });

  const test = () =>
    run("test", async () => {
      const result = await sendTestAction();
      if (result) {
        toast({ message: errors(result.error.code), tone: "danger" });
        return false;
      }
      toast({ message: t("testSent"), tone: "success" });
      return false;
    });

  const shown = state && refused ? { ...state, permission: "denied" as const } : state;
  return (
    <div className="flex flex-col gap-3">
      <Text weight="medium">{on ? t("thisDeviceOn") : t("thisDeviceOff")}</Text>
      <Text tone="muted">{t("deviceCount", { count: deviceCount })}</Text>
      {on ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" loading={busy === "test"} onClick={() => void test()}>
            {t("sendTest")}
          </Button>
          <Button variant="ghost" loading={busy === "off"} onClick={() => void turnOff()}>
            {t("turnOff")}
          </Button>
        </div>
      ) : shown === null ? null : canAllow(shown) ? (
        <Button loading={busy === "on"} onClick={() => void turnOn()}>
          {t("turnOn")}
        </Button>
      ) : (
        <DeviceHelp state={shown} />
      )}
    </div>
  );
}
