"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

import { houseChannels, type OpenChannel } from "./house-channels";
import { combineBursts, isForScreen, refreshesOnJoin, unlessOffline } from "./live-refresh";

/** Channels still closing, by house: a new one for the house waits for it. */
const closing = new Map<string, Promise<unknown>>();

/** The house's private channel (migration 0016: only its members may join). */
const openHouseChannel: OpenChannel = (houseId, { onMessage, onJoined }) => {
  const supabase = createSupabaseBrowserClient();
  let channel: RealtimeChannel | null = null;
  let closed = false;
  const ready = (closing.get(houseId) ?? Promise.resolve()).then(async () => {
    // The sign-in token first: a join without it is refused (the channel is
    // private) and only retried seconds later.
    await supabase.realtime.setAuth().catch(() => undefined);
    if (closed) return;
    channel = supabase
      .channel(`shopping:${houseId}`, { config: { private: true } })
      .on("broadcast", { event: "changed" }, ({ payload }) => onMessage(payload))
      .subscribe((status) => {
        if (status === "SUBSCRIBED") onJoined();
      });
  });
  return {
    close() {
      closed = true;
      const removed = ready
        .then(() => (channel ? supabase.removeChannel(channel) : undefined))
        .catch(() => undefined);
      closing.set(houseId, removed);
      void removed.then(() => {
        if (closing.get(houseId) === removed) closing.delete(houseId);
      });
    },
  };
};

const channels = houseChannels(openHouseChannel);

/**
 * Keeps a shopping screen up to date while it's open (spec 005, AC-1.6;
 * research R2). It listens on the house's private channel, where the
 * database announces "list X changed" (ids only, migration 0016), and draws
 * the screen again from the server when a change is for what it shows: any
 * list on Shopping, or the one list. At most one refresh every 500 ms.
 *
 * It also refreshes when the phone wakes, comes back online or the channel
 * joins (the first time too: a change made between drawing the screen and
 * joining would otherwise be missed), since changes may have been missed
 * meanwhile. The home screen passes `catchUpOnFirstJoin={false}`: it is
 * opened far more often than Shopping, and drawing it twice on every visit
 * costs more than a sign missed for a second (it shows at the next change).
 * Offline it doesn't try: coming back online refreshes.
 * It stops listening when the screen closes. It shows nothing.
 */
export function LiveRefresh({
  houseId,
  listId,
  catchUpOnFirstJoin = true,
}: {
  houseId: string;
  listId?: string;
  catchUpOnFirstJoin?: boolean;
}) {
  const router = useRouter();

  useEffect(() => {
    const bursts = combineBursts(unlessOffline(() => router.refresh()));
    const stopListening = channels.listen(houseId, {
      onMessage: (payload) => {
        if (isForScreen(payload, listId)) bursts.request();
      },
      onJoined: (again) => {
        if (refreshesOnJoin(again, catchUpOnFirstJoin)) bursts.request();
      },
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
      stopListening();
    };
  }, [houseId, listId, catchUpOnFirstJoin, router]);

  return null;
}
