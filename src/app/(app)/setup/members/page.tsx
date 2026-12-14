import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { requireMember } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { requireReleased } from "@/lib/release";
import { getSetupChecklist, suggestColor } from "@/modules/identity";
import { Button, Card, CenteredCard, isMemberColor, Steps, Text } from "@/ui";

import { afterMembersStep, stepCount, visibleSteps } from "../next-step";
import { setupReleases } from "../releases";
import { finishMembersStepAction } from "./actions";
import { InviteLink } from "./InviteLink";
import { FinishButton } from "./FinishButton";
import { KidForm } from "./KidForm";

/**
 * The members step (spec 002, AC-1.5; contracts/routes.md `/setup/members`):
 * invite adults with a link and add kids, any number of times. "Done"
 * finishes the step; "Skip for now" leaves it on the checklist. Admins only.
 */
export default async function MembersStepPage() {
  await requireReleased("houses");
  const { user, member } = await requireMember();
  if (member.role !== "admin") notFound();
  const t = await getTranslations("setup");
  const color = await withUserTransaction(user, suggestColor);
  // Spec 003 (AC-8.1): "Money basics" comes next while money is released.
  const released = await setupReleases();
  const total = stepCount(released);
  const after = afterMembersStep(
    visibleSteps(await withUserTransaction(user, getSetupChecklist), released),
  );
  const today = new Date().toISOString().slice(0, 10);
  return (
    <CenteredCard>
      <Steps current={3} total={total} label={t("steps", { current: 3, total })} />
      <Text variant="title" as="h1">
        {t("members.title")}
      </Text>

      <Card as="section">
        <div className="flex flex-col gap-3">
          <Text variant="subtitle" as="h2">
            {t("members.inviteTitle")}
          </Text>
          <Text tone="muted">{t("members.inviteText")}</Text>
          <InviteLink />
        </div>
      </Card>

      <Card as="section">
        <div className="flex flex-col gap-3">
          <Text variant="subtitle" as="h2">
            {t("members.kidsTitle")}
          </Text>
          <Text tone="muted">{t("members.kidsText")}</Text>
          <KidForm suggestedColor={isMemberColor(color) ? color : 1} today={today} />
        </div>
      </Card>

      <div className="flex flex-col gap-2">
        <form action={finishMembersStepAction}>
          <FinishButton>{t("members.done")}</FinishButton>
        </form>
        <Button href={after} variant="ghost" fullWidth>
          {t("skip")}
        </Button>
      </div>
    </CenteredCard>
  );
}
