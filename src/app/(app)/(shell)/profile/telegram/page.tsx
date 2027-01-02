import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDate } from "@/lib/format";
import { getMyTelegram } from "@/modules/assistant";
import { Card, FormWidth, PageBody, Text, TopBar } from "@/ui";

import { assistantPage, currentSetup } from "../../assistant-server";
import { ConnectTelegram } from "./ConnectTelegram";
import { DisconnectTelegram } from "./DisconnectTelegram";

/**
 * Profile → Telegram (spec 016, AC-1.3, AC-1.4, AC-1.6;
 * contracts/assistant.md): connect; or the linked account, since when, and
 * Disconnect; or that an admin can turn the assistant on. Only ever the
 * person's own account. Behind the `assistant` switch.
 */
export default async function TelegramPage() {
  const { user, house } = await assistantPage();
  const t = await getTranslations("assistant");
  const profile = await getTranslations("profile");
  const { houseIsOn, linked } = await withUserTransaction(user, getMyTelegram);
  const isSetUp = currentSetup() !== null;
  return (
    <>
      <TopBar title={t("profile.title")} back={{ href: "/profile", label: profile("back") }} />
      <PageBody>
        <FormWidth>
          {!isSetUp ? <Text tone="muted">{t("notSetUp")}</Text> : null}
          {isSetUp && !houseIsOn ? <Text>{t("profile.houseOff")}</Text> : null}
          {linked ? (
            <Card as="section" labelledBy="telegram-account">
              <div className="flex flex-col items-start gap-3">
                <Text variant="subtitle" as="h2" id="telegram-account">
                  {t("profile.account")}
                </Text>
                <div className="max-w-full wrap-anywhere">
                  <Text>
                    {t("profile.linked", {
                      name: linked.name,
                      date: formatDate(linked.since, house.timeZone),
                    })}
                  </Text>
                </div>
                <DisconnectTelegram />
              </div>
            </Card>
          ) : null}
          {isSetUp && houseIsOn ? (
            <Card as="section">
              <div className="flex flex-col items-start gap-3">
                {linked ? null : <Text>{t("profile.how")}</Text>}
                {/* A new start once it's connected: the code on the screen was used. */}
                <ConnectTelegram
                  key={linked?.since.toISOString() ?? "none"}
                  isLinked={linked !== null}
                />
              </div>
            </Card>
          ) : null}
        </FormWidth>
      </PageBody>
    </>
  );
}
