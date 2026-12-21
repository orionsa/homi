import { DocumentRow, type DocumentRowProps } from "@/ui";

import { TodaySection } from "./TodaySection";

/**
 * "Renewals" on Today (spec 010, AC-7.1–7.3): documents to renew or expired,
 * expired first, then soonest; each row with whose it is, how far its expiry
 * is, and who has its renewal or "Open pool", opening the document. The page
 * leaves it out when empty or while documents aren't released.
 */
export function TodayRenewals({
  title,
  rows,
}: {
  title: string;
  rows: { id: string; row: DocumentRowProps }[];
}) {
  return (
    <TodaySection id="today-renewals" title={title}>
      {rows.map(({ id, row }) => (
        <li key={id}>
          <DocumentRow {...row} />
        </li>
      ))}
    </TodaySection>
  );
}
