"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { Button, QrCode, Text, toast } from "@/ui";

import { connectTelegramAction } from "./actions";

type Code = { url: string; qr: { path: string; size: number } };

/** Tailwind's `lg`: a computer, which has no Telegram to open more often than not. */
const COMPUTER = "(min-width: 1024px)";

/**
 * "Connect Telegram" (spec 016, AC-1.4): on a phone it opens Telegram on the
 * bot; on a computer it shows a code to scan with the phone. Homi looks for the
 * connection when the person comes back to this screen, never by asking again
 * and again (FR-015).
 */
export function ConnectTelegram({ isLinked }: { isLinked: boolean }) {
  const t = useTranslations("assistant.profile");
  const failed = useTranslations("assistant")("failed");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [code, setCode] = useState<Code | null>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!started) return;
    const look = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => {
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
    };
  }, [started, router]);

  const connect = () =>
    startTransition(async () => {
      const result = await connectTelegramAction();
      if ("error" in result) {
        toast({ message: failed, tone: "danger" });
        return;
      }
      setStarted(true);
      if (window.matchMedia(COMPUTER).matches) setCode(result);
      else window.location.assign(result.url);
    });

  if (!code) {
    return (
      <Button variant={isLinked ? "secondary" : "primary"} loading={pending} onClick={connect} wrap>
        {t(isLinked ? "replace" : "connect")}
      </Button>
    );
  }
  return (
    <div className="flex flex-col items-start gap-4">
      <Text>{t("scan")}</Text>
      <QrCode path={code.qr.path} size={code.qr.size} label={t("qrLabel")} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => router.refresh()}>{t("check")}</Button>
        <Button variant="secondary" href={code.url} external="new-tab" wrap>
          {t("openTelegram")}
        </Button>
      </div>
    </div>
  );
}
