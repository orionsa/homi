import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { requireMember } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { FEATURES, isReleased, type Feature } from "@/lib/release";
import { countUnread } from "@/modules/notifications";
import { countWaitingForMe } from "@/modules/tasks";

import { NAV_ENTRIES, QUICK_ADD_ENTRIES, visibleEntries } from "./navigation";
import { ShellClient } from "./ShellClient";

/**
 * The app's frame around every members' screen (spec 006, US1, US2; research
 * R5): the sidebar on computers, the menu button and drawer on phones, and
 * quick add. Guided setup and visitors' screens sit outside this group, so
 * they have none of it (AC-1.9).
 *
 * The navigation's facts are read here on the server (the house, which
 * switches are on, what "+" can add, how many tasks wait for the person's
 * answer) and handed to the browser part as plain values; the browser part
 * marks the current item from the address.
 */
export default async function ShellLayout({ children }: { children: ReactNode }) {
  const { user, house, member } = await requireMember();
  const navigation = await getTranslations("navigation");
  const common = await getTranslations("common");

  const switches = new Map<Feature, boolean>();
  for (const feature of FEATURES) switches.set(feature, await isReleased(feature));
  const released = (feature: Feature) => switches.get(feature) === true;

  // Spec 007 (AC-2.2): how many tasks wait for the person's answer, next to Tasks.
  const waiting = released("tasks") ? await withUserTransaction(user, countWaitingForMe) : 0;

  // Spec 008 (AC-2.2): the bell's number, while notifications are released.
  const unread = released("notifications") ? await withUserTransaction(user, countUnread) : null;

  const items = visibleEntries(NAV_ENTRIES, released).map((entry) => ({
    id: entry.id,
    label: navigation(entry.labelKey),
    icon: entry.icon,
    href: entry.href,
    group: entry.group,
    size: entry.size,
    matches: entry.matches,
    ...(entry.id === "tasks" && waiting > 0
      ? { count: { value: waiting, label: navigation("waitingCount", { count: waiting }) } }
      : {}),
  }));
  const kinds = visibleEntries(QUICK_ADD_ENTRIES, released).map((entry) => ({
    id: entry.id,
    label: navigation(entry.labelKey),
    addLabel: navigation(entry.addLabelKey),
    href: entry.href,
  }));

  return (
    <ShellClient
      items={items}
      kinds={kinds}
      houseName={house.name}
      // The house's emoji is part of spec 002's house settings.
      houseEmoji={released("houses") ? house.emoji : null}
      // Spec 008: the service worker shows notifications while Homi is closed.
      notifications={released("notifications")}
      bell={
        unread === null
          ? null
          : {
              count: unread,
              label: navigation("bell", { count: unread }),
              // Decision #92: the bell and list update live on the person's channel.
              memberId: member.id,
            }
      }
      labels={{
        navigation: navigation("label"),
        menu: navigation("menu"),
        close: common("close"),
        add: navigation("add"),
        signOut: common("signOut"),
      }}
    >
      {children}
    </ShellClient>
  );
}
