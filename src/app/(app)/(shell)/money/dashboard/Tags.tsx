import { getTranslations } from "next-intl/server";

import type { TagTotal } from "@/modules/finance";
import { Card, MoneyRow, Text } from "@/ui";

/**
 * Part 6, Tags (AC-5.3, AC-5.4; research R8): each tag that isn't archived
 * with what it finally cost across all months, each opening its page. Tag
 * totals are never added together. Hidden when there are none.
 */
export async function Tags({ tags }: { tags: readonly TagTotal[] }) {
  const t = await getTranslations("money.dashboard");
  if (tags.length === 0) return null;
  return (
    <Card as="section" labelledBy="tags">
      <div className="flex flex-col gap-2">
        <Text variant="subtitle" as="h2" id="tags">
          {t("tags")}
        </Text>
        <ul className="flex flex-col">
          {tags.map((tag) => (
            <li key={tag.tagId}>
              <MoneyRow amount={tag.total} label={tag.name} href={`/money/tags/${tag.tagId}`} />
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
