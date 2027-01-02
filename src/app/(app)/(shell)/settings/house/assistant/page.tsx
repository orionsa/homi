import { getTranslations } from "next-intl/server";

import { withUserTransaction } from "@/lib/db/transaction";
import { formatDate } from "@/lib/format";
import { getAssistantSettings } from "@/modules/assistant";
import { Card, FormWidth, PageBody, Text, TopBar } from "@/ui";

import { assistantPage, currentSetup } from "../../../assistant-server";
import { AssistantSwitch } from "./AssistantSwitch";

/**
 * House settings → Assistant (spec 016, AC-1.1, AC-1.2;
 * contracts/assistant.md): what is sent to whom, before anything is, then
 * whether it's on and who changed it last. Every adult reads it; only an admin
 * has the button. Behind the `assistant` switch.
 */
export default async function AssistantPage() {
  const { user, member, house } = await assistantPage();
  const t = await getTranslations("assistant");
  const settings = await getTranslations("houseSettings");
  const setup = currentSetup();
  const { isOn, changed } = await withUserTransaction(user, getAssistantSettings);
  const provider = setup?.ai.providerName ?? "";
  return (
    <>
      <TopBar title={t("title")} back={{ href: "/settings/house", label: settings("back") }} />
      <PageBody>
        <FormWidth>
          {setup ? (
            <>
              <Card as="section" labelledBy="assistant-note">
                <div className="flex flex-col gap-3">
                  <Text variant="subtitle" as="h2" id="assistant-note">
                    {t("note.title")}
                  </Text>
                  <Text>{t("note.what")}</Text>
                  <Text>{t("note.telegram")}</Text>
                  <Text>{t("note.ai", { provider })}</Text>
                  <Text>{t("note.people", { provider })}</Text>
                  <Text>{t("note.secrets")}</Text>
                </div>
              </Card>
              <Card as="section" labelledBy="assistant-state">
                <div className="flex flex-col items-start gap-3">
                  <Text variant="subtitle" as="h2" id="assistant-state">
                    {t(isOn ? "on" : "off")}
                  </Text>
                  {changed?.by ? (
                    <Text tone="muted">
                      {t("changed", {
                        name: changed.by,
                        date: formatDate(changed.at, house.timeZone),
                      })}
                    </Text>
                  ) : null}
                  {isOn ? <Text>{t("afterOn")}</Text> : null}
                  {member.role === "admin" ? (
                    <AssistantSwitch isOn={isOn} />
                  ) : (
                    <Text tone="muted">{t("adminOnly")}</Text>
                  )}
                </div>
              </Card>
            </>
          ) : (
            <Text tone="muted">{t("notSetUp")}</Text>
          )}
        </FormWidth>
      </PageBody>
    </>
  );
}
