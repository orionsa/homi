import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { getMembership } from "@/lib/auth";
import { parseEnv } from "@/lib/env";
import { assistantSetup } from "@/modules/assistant";
import { CenteredCard, Text } from "@/ui";

import { LanguageSwitch } from "../../language/LanguageSwitch";

/** Points shown only where the assistant is set up, since nothing goes to these services without it (spec 016). */
const ASSISTANT_POINTS = new Set<string>([
  "sections.collect.telegram",
  "sections.processors.telegram",
  "sections.processors.assistant",
]);

/** The policy's sections, each with its heading and points, in order (messages: privacy.sections). */
const SECTIONS = [
  [
    "sections.collect.title",
    [
      "sections.collect.google",
      "sections.collect.household",
      "sections.collect.telegram",
      "sections.collect.cookies",
    ],
  ],
  ["sections.see.title", ["sections.see.members"]],
  ["sections.never.title", ["sections.never.ads"]],
  [
    "sections.processors.title",
    [
      "sections.processors.supabase",
      "sections.processors.vercel",
      "sections.processors.google",
      "sections.processors.export",
      "sections.processors.calendar",
      "sections.processors.github",
      "sections.processors.push",
      "sections.processors.telegram",
      "sections.processors.assistant",
    ],
  ],
  ["sections.logs.title", ["sections.logs.logs", "sections.logs.backups"]],
  [
    "sections.rights.title",
    [
      "sections.rights.purpose",
      "sections.rights.law",
      "sections.rights.erase",
      "sections.rights.howTo",
    ],
  ],
] as const;

/**
 * The public privacy page (spec 004, AC-2.1–2.3; docs/product/privacy.md
 * "What the privacy page says"). Open to everyone: in Hebrew before sign-in,
 * in the member's own language after. The contact address comes from the
 * HOMI_CONTACT_EMAIL setting, never from the repository.
 */
export default async function PrivacyPage() {
  const t = await getTranslations("privacy");
  const env = parseEnv(process.env);
  const contactEmail = env.HOMI_CONTACT_EMAIL;
  const assistant = assistantSetup(env);
  // Named after the AI service in the settings, so the two can't differ (spec 016, FR-013).
  const names = { provider: assistant?.ai.providerName ?? "" };
  // Members change their language in their profile instead (AC-4.2).
  const member = await getMembership();
  return (
    <CenteredCard width="reading">
      {member ? null : <LanguageSwitch page="privacy" />}
      <Text variant="display">{t("title")}</Text>
      <Text tone="muted">{t("updated")}</Text>
      <Text>{t("intro")}</Text>
      {SECTIONS.map(([title, points]) => (
        <section key={title} className="flex flex-col gap-2">
          <Text variant="title">{t(title)}</Text>
          <ul className="flex list-disc flex-col gap-1 ps-6">
            {points
              .filter((point) => assistant !== null || !ASSISTANT_POINTS.has(point))
              .map((point) => (
                <li key={point}>
                  <Text>{t(point, names)}</Text>
                </li>
              ))}
          </ul>
        </section>
      ))}
      <section className="flex flex-col gap-2">
        <Text variant="title">{t("contactTitle")}</Text>
        {contactEmail ? (
          <Text>
            {t.rich("contact", {
              email: contactEmail,
              link: (address) => (
                <a href={`mailto:${contactEmail}`} dir="ltr" className="underline">
                  {address}
                </a>
              ),
            })}
          </Text>
        ) : (
          <Text tone="muted">{t("contactMissing")}</Text>
        )}
      </section>
      <Link href="/" className="underline">
        {t("home")}
      </Link>
    </CenteredCard>
  );
}
