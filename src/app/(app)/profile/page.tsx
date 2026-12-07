import { getTranslations } from "next-intl/server";

import { requireMember } from "@/lib/auth";
import { isReleased } from "@/lib/release";
import { ArrowLeft, Button, Card, Chip, Text } from "@/ui";

import { savePreference } from "./actions";
import { LeaveHouse } from "./LeaveHouse";

const LANGUAGES = ["he", "en"] as const;
const THEMES = ["system", "light", "dark"] as const;

/**
 * The profile screen (contracts/routes.md "/profile"; FR-012): the member's
 * language and theme, each a row of chips. Pressing one saves it and the whole
 * app changes at once; the choice follows the member to every device.
 *
 * Spec 002 (AC-3.9), with the `houses` switch on: "Leave house", after a
 * confirmation. (T016 adds the name, photo and colour.)
 */
export default async function ProfilePage() {
  const { member, house } = await requireMember();
  const t = await getTranslations("profile");
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 p-4">
      <div>
        <Button href="/" variant="ghost" icon={ArrowLeft}>
          {t("back")}
        </Button>
      </div>
      <Text variant="title" as="h1">
        {t("title")}
      </Text>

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

      {(await isReleased("houses")) ? (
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
    </main>
  );
}

/**
 * One setting as a row of chips. Each chip is a button that saves its value;
 * the selected one is marked for screen readers too (aria-pressed).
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
    <form action={savePreference}>
      <fieldset className="flex flex-col gap-2">
        <Text variant="label" as="legend">
          {legend}
        </Text>
        <div className="flex flex-wrap gap-2">
          {options.map((option) => (
            <button
              key={option.value}
              type="submit"
              name={name}
              value={option.value}
              aria-pressed={option.value === selected}
              className="inline-flex min-h-11 items-center rounded-full"
            >
              <Chip selected={option.value === selected}>{option.label}</Chip>
            </button>
          ))}
        </div>
      </fieldset>
    </form>
  );
}
