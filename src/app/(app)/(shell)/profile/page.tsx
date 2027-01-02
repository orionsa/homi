import { getTranslations } from "next-intl/server";

import { requireMember } from "@/lib/auth";
import { photoUrl } from "@/lib/photos/paths";
import { isReleased } from "@/lib/release";
import { Button, Card, FormWidth, isMemberColor, ListSection, PageBody, Text, TopBar } from "@/ui";

import { savePreference } from "./actions";
import { ChoiceButton } from "./ChoiceButton";
import { LeaveHouse } from "./LeaveHouse";
import { ProfileForm } from "./ProfileForm";

const LANGUAGES = ["he", "en"] as const;
const THEMES = ["system", "light", "dark"] as const;

/**
 * The profile screen (contracts/routes.md "/profile"; FR-012): the member's
 * language and theme, each a row of chips. Pressing one saves it and the whole
 * app changes at once; the choice follows the member to every device.
 *
 * Spec 002, with the `houses` switch on: the member's name, photo and colour
 * (AC-4.2), and "Leave house" after a confirmation (AC-3.9). With it off,
 * spec 001's two settings only.
 *
 * Spec 008, while notifications are released: a way to Profile →
 * Notifications (AC-1.6, AC-7.4). Spec 013, while Calendar sync is released:
 * an adult's way to Profile → Google Calendar (AC-1.1, AC-6.8). Spec 016, while
 * the assistant is released: an adult's way to Profile → Telegram (AC-1.3).
 */
export default async function ProfilePage() {
  const { member, house } = await requireMember();
  const t = await getTranslations("profile");
  const housesOn = await isReleased("houses");
  const notificationsOn = await isReleased("notifications");
  const calendarOn =
    member.role !== "kid" && (await isReleased("tasks")) && (await isReleased("calendar"));
  const calendar = await getTranslations("googleCalendar");
  const assistantOn = member.role !== "kid" && (await isReleased("assistant"));
  const assistant = await getTranslations("assistant.profile");
  return (
    <>
      <TopBar title={t("title")} />
      <PageBody>
        <FormWidth>
          {housesOn ? (
            <Card as="section">
              <ProfileForm
                displayName={member.displayName}
                color={isMemberColor(member.color) ? member.color : 1}
                photoUrl={photoUrl(member.photoPath)}
              />
            </Card>
          ) : null}

          <ChoiceRow
            legend={t("language")}
            name="language"
            options={LANGUAGES.map((value) => ({ value, label: t(`languages.${value}`) }))}
            selected={member.language}
          />
          <ChoiceRow
            legend={t("theme")}
            name="theme"
            options={THEMES.map((value) => ({ value, label: t(`themes.${value}`) }))}
            selected={member.theme}
          />

          {notificationsOn ? (
            <Card as="section" labelledBy="profile-notifications">
              <div className="flex flex-col gap-3">
                <Text variant="subtitle" as="h2" id="profile-notifications">
                  {t("notifications.title")}
                </Text>
                <Text tone="muted">{t("notifications.intro")}</Text>
                <Button href="/profile/notifications" variant="secondary">
                  {t("notifications.open")}
                </Button>
              </div>
            </Card>
          ) : null}

          {calendarOn ? (
            <Card as="section" labelledBy="profile-calendar">
              <div className="flex flex-col gap-3">
                <Text variant="subtitle" as="h2" id="profile-calendar">
                  {calendar("title")}
                </Text>
                <Text tone="muted">{calendar("intro")}</Text>
                <Button href="/profile/google-calendar" variant="secondary">
                  {calendar("open")}
                </Button>
              </div>
            </Card>
          ) : null}

          {assistantOn ? (
            <Card as="section" labelledBy="profile-telegram">
              <div className="flex flex-col gap-3">
                <Text variant="subtitle" as="h2" id="profile-telegram">
                  {assistant("title")}
                </Text>
                <Text tone="muted">{assistant("intro")}</Text>
                <Button href="/profile/telegram" variant="secondary">
                  {assistant("open")}
                </Button>
              </div>
            </Card>
          ) : null}

          {housesOn ? (
            <Card as="section">
              <div className="flex flex-col gap-3">
                <Text variant="subtitle" as="h2">
                  {t("leaveTitle")}
                </Text>
                <Text tone="muted">{t("leaveText")}</Text>
                <LeaveHouse houseName={house.name} />
              </div>
            </Card>
          ) : null}
        </FormWidth>
      </PageBody>
    </>
  );
}

/**
 * One setting as a row of chips. Each chip is a button that saves its value;
 * the selected one is marked for screen readers too (aria-pressed). While it
 * saves, the pressed chip shows a spinner and the row can't be pressed again
 * (spec 006, AC-3.1).
 */
function ChoiceRow({
  legend,
  name,
  options,
  selected,
}: {
  legend: string;
  name: "language" | "theme";
  options: { value: string; label: string }[];
  selected: string;
}) {
  return (
    <ListSection>
      <form action={savePreference}>
        <fieldset className="flex flex-col gap-2">
          <Text variant="label" as="legend">
            {legend}
          </Text>
          <div className="flex flex-wrap gap-2">
            {options.map((option) => (
              <ChoiceButton
                key={option.value}
                name={name}
                value={option.value}
                label={option.label}
                selected={option.value === selected}
              />
            ))}
          </div>
        </fieldset>
      </form>
    </ListSection>
  );
}
