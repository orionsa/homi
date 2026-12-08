import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { getMembership, requireUser } from "@/lib/auth";
import { isolate } from "@/lib/format";
import { withUserTransaction } from "@/lib/db/transaction";
import { requireReleased } from "@/lib/release";
import { previewInvite } from "@/modules/identity";
import { Button, Card, Text } from "@/ui";

import { JoinForm } from "./JoinForm";

/** The token is in the address: keep it out of search engines and other sites. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * An invite link (spec 002, US2; contracts/routes.md `/join/[token]`).
 * Signed-out visitors are sent to sign in and come back here (the request
 * proxy, AC-2.1). Then one of three screens:
 *
 * - already in a house: one house only (AC-2.5), whatever the link;
 * - a link that doesn't work, for any reason: one message (AC-2.4);
 * - otherwise: the house's name and emoji and who invited them, with Join
 *   and Not now (AC-2.2), and nothing else about the house.
 *
 * The token is never logged (src/lib/log.ts removes it from addresses).
 */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  await requireReleased("houses");
  const user = await requireUser();
  const { token } = await params;
  const t = await getTranslations("join");
  const errors = await getTranslations("identityErrors");

  if (await getMembership()) {
    return (
      <Screen>
        <Text variant="title" as="h1">
          {t("oneHouseTitle")}
        </Text>
        <Text tone="muted">{errors("already-in-house")}</Text>
        <Button href="/" fullWidth>
          {t("goHome")}
        </Button>
      </Screen>
    );
  }

  const invite = await withUserTransaction(user, (tx) => previewInvite(tx, token));
  if (!invite) {
    return (
      <Screen>
        <Text variant="title" as="h1">
          {t("invalidTitle")}
        </Text>
        <Text tone="muted">{errors("invite-invalid")}</Text>
        <Button href="/no-house" variant="secondary" fullWidth>
          {t("back")}
        </Button>
      </Screen>
    );
  }

  return (
    <Screen>
      <Text tone="muted">{t("invited")}</Text>
      <Card as="section">
        <div className="flex flex-col items-center gap-2 text-center">
          {invite.emoji ? (
            <span className="text-5xl leading-none" aria-hidden="true">
              {invite.emoji}
            </span>
          ) : null}
          <Text variant="title" as="h1" userText>
            {invite.houseName}
          </Text>
          {invite.inviterName ? (
            <Text tone="muted">{t("invitedBy", { name: isolate(invite.inviterName) })}</Text>
          ) : null}
        </div>
      </Card>
      <JoinForm token={token} />
    </Screen>
  );
}

function Screen({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 p-4">
      {children}
    </main>
  );
}
