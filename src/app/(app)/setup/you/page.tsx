import { getTranslations } from "next-intl/server";

import { getSignInProfile, requireMember } from "@/lib/auth";
import { withUserTransaction } from "@/lib/db/transaction";
import { photoUrl } from "@/lib/photos/paths";
import { requireReleased } from "@/lib/release";
import { getSetupChecklist } from "@/modules/identity";
import { CenteredCard, isMemberColor, Steps, Text } from "@/ui";

import { afterYouStep, stepCount, visibleSteps } from "../next-step";
import { setupReleases } from "../releases";
import { YouForm } from "./YouForm";

/**
 * The "you" step (spec 002, AC-1.4; contracts/routes.md `/setup/you`): the
 * member's name, photo and colour, prefilled; a member without a photo is
 * offered their Google picture. After creating a house it's step 2 of 3.
 */
export default async function YouStepPage() {
  await requireReleased("houses");
  const { user, member } = await requireMember();
  const t = await getTranslations("setup");
  const [steps, profile] = await Promise.all([
    withUserTransaction(user, getSetupChecklist),
    getSignInProfile(),
  ]);
  const released = await setupReleases();
  const next = afterYouStep(visibleSteps(steps, released));
  const total = stepCount(released);
  const offersGooglePhoto = member.photoPath === null && profile?.hasGooglePicture === true;
  return (
    <CenteredCard>
      {next === "/setup/members" ? (
        <Steps current={2} total={total} label={t("steps", { current: 2, total })} />
      ) : null}
      <div className="flex flex-col gap-1">
        <Text variant="title" as="h1">
          {t("you.title")}
        </Text>
        <Text tone="muted">{t("you.intro")}</Text>
      </div>
      <YouForm
        displayName={member.displayName}
        color={isMemberColor(member.color) ? member.color : 1}
        photoUrl={offersGooglePhoto ? "/photos/google" : photoUrl(member.photoPath)}
        offersGooglePhoto={offersGooglePhoto}
        next={next}
      />
    </CenteredCard>
  );
}
