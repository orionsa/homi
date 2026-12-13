"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

import { combineBursts, isForScreen } from "./live-refresh";

/**
 * Keeps a shopping screen up to date while it's open (spec 005, AC-1.6;
 * research R2). It listens on the house's private channel, where the
 * database announces "list X changed" (ids only, migration 0016), and draws
 * the screen again from the server when a change is for what it shows: any
 * list on Shopping, or the one list. At most one refresh every 500 ms.
 *
 * It also refreshes when the phone wakes, comes back online or the channel
 * joins again after a break, since changes may have been missed meanwhile.
 * It leaves the channel when the screen closes. It shows nothing.
 */
export function LiveRefresh({ houseId, listId }: { houseId: string; listId?: string }) {
  const router = useRouter();

  useEffect(() => {
    const bursts = combineBursts(() => router.refresh());
    const supabase = createSupabaseBrowserClient();
    let joinedBefore = false;
    const channel = supabase
      .channel(`shopping:${houseId}`, { config: { private: true } })
      .on("broadcast", { event: "changed" }, ({ payload }) => {
        if (isForScreen(payload, listId)) bursts.request();
      })
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        // The first join comes with a fresh screen; a later one follows a break.
        if (joinedBefore) bursts.request();
        joinedBefore = true;
      });

    const onWake = () => {
      if (document.visibilityState === "visible") bursts.request();
    };
    const onOnline = () => bursts.request();
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("online", onOnline);

    return () => {
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("online", onOnline);
      bursts.stop();
      void supabase.removeChannel(channel);
    };
  }, [houseId, listId, router]);

  return null;
}
