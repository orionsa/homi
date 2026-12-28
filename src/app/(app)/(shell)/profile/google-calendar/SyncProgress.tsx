"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { unlessOffline } from "../../shopping/live-refresh";

/** How often the screen looks whether it's done (spec 013, research R11). */
const CHECK_EVERY_MS = 3_000;

/**
 * What's happening with the calendar, read out when it changes. While
 * something is `going`, the screen draws itself again every 3 seconds, until
 * it's done or the screen closes. Homi finishes it either way (AC-1.5).
 */
export function SyncProgress({ going, children }: { going: boolean; children: ReactNode }) {
  const router = useRouter();
  useEffect(() => {
    if (!going) return;
    const timer = setInterval(
      unlessOffline(() => router.refresh()),
      CHECK_EVERY_MS,
    );
    return () => clearInterval(timer);
  }, [going, router]);
  return (
    <div role="status" className="flex flex-col items-start gap-3">
      {children}
    </div>
  );
}
