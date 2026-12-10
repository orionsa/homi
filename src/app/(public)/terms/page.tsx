import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { getMembership } from "@/lib/auth";
import { parseEnv } from "@/lib/env";
import { Card, Text } from "@/ui";

import { LanguageSwitch } from "../../language/LanguageSwitch";

/** The terms' sections, each with its heading and points, in order (messages: terms.sections). */
const SECTIONS = [
  [
    "sections.project.title",
    [
      "sections.project.personal",
      "sections.project.notCommercial",
      "sections.project.experimental",
      "sections.project.choice",
    ],
  ],
  [
    "sections.who.title",
    ["sections.who.age", "sections.who.minors", "sections.who.access", "sections.who.account"],
  ],
  [
    "sections.asIs.title",
    [
      "sections.asIs.noWarranty",
      "sections.asIs.noGuarantee",
      "sections.asIs.notReliable",
      "sections.asIs.notAdvice",
    ],
  ],
  [
    "sections.you.title",
    [
      "sections.you.content",
      "sections.you.rules",
      "sections.you.license",
      "sections.you.indemnity",
    ],
  ],
  [
    "sections.liability.title",
    ["sections.liability.exclusion", "sections.liability.cap", "sections.liability.law"],
  ],
  ["sections.others.title", ["sections.others.services"]],
  [
    "sections.changes.title",
    ["sections.changes.service", "sections.changes.terms", "sections.changes.stop"],
  ],
  [
    "sections.law.title",
    ["sections.law.governing", "sections.law.courts", "sections.law.individual"],
  ],
  [
    "sections.general.title",
    [
      "sections.general.entire",
      "sections.general.severability",
      "sections.general.waiver",
      "sections.general.transfer",
      "sections.general.language",
    ],
  ],
] as const;

/**
 * The public terms-of-use page (spec 004, AC-5.1–5.2; docs/product/privacy.md
 * "What the terms page says"). Open to everyone: in Hebrew before sign-in, in
 * the member's own language after. The contact address comes from the
 * HOMI_CONTACT_EMAIL setting, never from the repository.
 */
export default async function TermsPage() {
  const t = await getTranslations("terms");
  const contactEmail = parseEnv(process.env).HOMI_CONTACT_EMAIL;
  // Members change their language in their profile instead (AC-4.2).
  const member = await getMembership();
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-4">
      {member ? null : <LanguageSwitch page="terms" />}
      <Text variant="display">{t("title")}</Text>
      <Text tone="muted">{t("updated")}</Text>
      <Card>
        <Text weight="bold">{t("notice")}</Text>
      </Card>
      {SECTIONS.map(([title, points]) => (
        <section key={title} className="flex flex-col gap-2">
          <Text variant="title">{t(title)}</Text>
          <ul className="flex list-disc flex-col gap-1 ps-6">
            {points.map((point) => (
              <li key={point}>
                <Text>{t(point)}</Text>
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
      <Text>
        {t.rich("privacy", {
          link: (text) => (
            <Link href="/privacy" className="underline">
              {text}
            </Link>
          ),
        })}
      </Text>
      <Link href="/" className="underline">
        {t("home")}
      </Link>
    </main>
  );
}
