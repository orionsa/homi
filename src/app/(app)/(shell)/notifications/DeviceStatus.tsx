"use client";

import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import {
  permission,
  pushSupport,
  type Permission,
  type PushSupport,
} from "@/lib/notifications/browser";
import { Text } from "@/ui";

export type DeviceState = { support: PushSupport; permission: Permission };

const noChanges = () => () => {};

/**
 * What this browser can do, read in the browser (spec 008, AC-1.2, AC-1.4).
 * Null on the server, which can't know. Read again on each drawing, so a
 * permission given or refused a moment ago shows.
 */
export function useDeviceState(): DeviceState | null {
  const key = useSyncExternalStore(
    noChanges,
    () => `${pushSupport()} ${permission()}`,
    () => null,
  );
  if (key === null) return null;
  const [support, given] = key.split(" ") as [PushSupport, Permission];
  return { support, permission: given };
}

/**
 * Why Allow can't work here, and what to do instead (AC-1.2, AC-1.4): an
 * iPhone in the browser, a browser without notifications, or notifications
 * blocked. Nothing when Allow can work.
 */
export function DeviceHelp({ state }: { state: DeviceState }) {
  const t = useTranslations("pushDevice");
  if (state.support === "ios-browser") {
    return (
      <div role="note" className="flex flex-col gap-1">
        <Text weight="medium">{t("iosBrowserTitle")}</Text>
        <Text tone="muted">{t("iosBrowser")}</Text>
      </div>
    );
  }
  if (state.support === "unsupported") {
    return (
      <div role="note">
        <Text tone="muted">{t("unsupported")}</Text>
      </div>
    );
  }
  if (state.permission === "denied") {
    return (
      <div role="note" className="flex flex-col gap-1">
        <Text weight="medium">{t("blockedTitle")}</Text>
        <Text tone="muted">{t("blocked")}</Text>
      </div>
    );
  }
  return null;
}

/** Whether Allow can work on this browser. */
export function canAllow(state: DeviceState | null): boolean {
  return state !== null && state.support === "supported" && state.permission !== "denied";
}
