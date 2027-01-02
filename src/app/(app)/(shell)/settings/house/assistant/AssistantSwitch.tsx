"use client";

import { useTranslations } from "next-intl";
import { useTransition } from "react";

import { Button, toast } from "@/ui";

import { setAssistantAction } from "./actions";

/** "Turn on" or "Turn off", for an admin (spec 016, AC-1.1, AC-1.2). */
export function AssistantSwitch({ isOn }: { isOn: boolean }) {
  const t = useTranslations("assistant");
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant={isOn ? "secondary" : "primary"}
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await setAssistantAction(!isOn);
          if (result?.error) {
            toast({
              message: t(result.error === "not-admin" ? "adminOnly" : "failed"),
              tone: "danger",
            });
          }
        })
      }
    >
      {t(isOn ? "turnOff" : "turnOn")}
    </Button>
  );
}
