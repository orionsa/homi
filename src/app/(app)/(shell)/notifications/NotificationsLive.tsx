"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

import { houseChannels, type OpenChannel } from "../shopping/house-channels";
import { combineBursts, unlessOffline } from "../shopping/live-refresh";

/** The person's private channel (migration 0034: only they may join it). */
const openMemberChannel: OpenChannel = (memberId, { onMessage, onJoined }) => {
  const supabase = createSupabaseBrowserClient();
  let channel: RealtimeChannel | null = null;
  let closed = false;
  const ready = (async () => {
    // The sign-in token first: the channel is private, so a join without it is refused.
    await supabase.realtime.setAuth().catch(() => undefined);
    if (closed) return;
    channel = supabase
      .channel(`notifications:${memberId}`, { config: { private: true } })
      .on("broadcast", { event: "changed" }, ({ payload }) => onMessage(payload))
      .subscribe((status) => {
        if (status === "SUBSCRIBED") onJoined();
      });
  })();
  return {
    close() {
      closed = true;
      void ready.then(() => (channel ? supabase.removeChannel(channel) : undefined));
    },
  };
};

const channels = houseChannels(openMemberChannel);

/**
 * Keeps the bell and the notifications list up to date while Homi is open
 * (decision #92). It listens on the person's private channel, where the
 * database announces "a notification of yours was added, read or removed"
 * (its id only, migration 0034), and draws the screen again from the server:
 * the frame's bell and, on Notifications, the list. At most one refresh every
 * 500 ms. It also refreshes after a reconnect and when the phone wakes, since
 * changes may have been missed meanwhile. It sits in the frame, so it keeps
 * listening while the person moves between screens. It shows nothing.
 */
export function NotificationsLive({ memberId }: { memberId: string }) {
  const router = useRouter();

  useEffect(() => {
    const bursts = combineBursts(unlessOffline(() => router.refresh()));
    const stopListening = channels.listen(memberId, {
      onMessage: () => bursts.request(),
      onJoined: (again) => {
        if (again) bursts.request();
      },
    });
    const onWake = () => {
      if (document.visibilityState === "visible") bursts.request();
    };
    document.addEventListener("visibilitychange", onWake);
    return () => {
      document.removeEventListener("visibilitychange", onWake);
      bursts.stop();
      stopListening();
    };
  }, [memberId, router]);

  return null;
}
