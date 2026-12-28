import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { withUserTransaction } from "@/lib/db/transaction";
import { parseEnv } from "@/lib/env";
import { requireReleased } from "@/lib/release";
import { getCalendarScreen, googleSettings } from "@/modules/google";
import { Card, FormWidth, PageBody, Text, TopBar } from "@/ui";

import { tasksPage } from "../../tasks/tasks-server";
import { CalendarPanel } from "./CalendarPanel";

/**
 * Profile → Google Calendar (spec 013, User Story 1; contracts/routes.md
 * `/profile/google-calendar`): what will appear, where, what Homi can't see,
 * and that changes are made in Homi (AC-1.1), then the person's own Google
 * account. Behind the `tasks` and `calendar` switches (AC-6.8).
 * `?connect=cancelled` is where a connection that wasn't made ends (AC-1.3).
 */
export default async function GoogleCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ connect?: string | string[] }>;
}) {
  const { user, member, house } = await tasksPage();
  await requireReleased("calendar");
  if (member.role === "kid") notFound();
  const t = await getTranslations("googleCalendar");
  const profile = await getTranslations("profile");
  const screen = googleSettings(parseEnv(process.env))
    ? await withUserTransaction(user, getCalendarScreen)
    : null;

  return (
    <>
      <TopBar title={t("title")} back={{ href: "/profile", label: profile("back") }} />
      <PageBody>
        <FormWidth>
          <Card as="section">
            <div className="flex flex-col gap-3">
              <Text>{t("what")}</Text>
              <Text>{t("where")}</Text>
              <Text>{t("access")}</Text>
              <Text>{t("changes")}</Text>
            </div>
          </Card>
          {screen ? (
            <CalendarPanel
              screen={screen}
              timeZone={house.timeZone}
              cancelled={(await searchParams).connect === "cancelled"}
            />
          ) : (
            <Text tone="muted">{t("notSetUp")}</Text>
          )}
        </FormWidth>
      </PageBody>
    </>
  );
}
