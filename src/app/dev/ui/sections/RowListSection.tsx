import { useTranslations } from "next-intl";

import { formatMoney } from "@/lib/format";
import { Card, ListSection, MemberRow, RowEmoji, RowList, TotalRow } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";
import { sampleMembers } from "./sample-people";

/**
 * RowList (spec 012): the rows of a list on a card. Today's design has lines
 * between them, or none; the new look has space between them in both.
 */
export function RowListSection() {
  const t = useTranslations("gallery");
  const rows = sampleMembers.map((member) => (
    <li key={member.name}>
      <MemberRow {...member} detail={t("samples.roleAdult")} href="#gallery-RowList" />
    </li>
  ));
  return (
    <GallerySection code="RowList" name={t("components.rowList")}>
      <GalleryRow label={t("rows.rowListLines")}>
        <div className="w-full" data-testid="row-list-lines">
          <Card>
            <RowList label={t("rows.rowListLines")}>{rows}</RowList>
          </Card>
        </div>
      </GalleryRow>
      <GalleryRow label={t("rows.rowListPlain")}>
        <div className="w-full" data-testid="row-list-plain">
          <Card>
            <RowList label={t("rows.rowListPlain")} lines={false}>
              {rows}
            </RowList>
          </Card>
        </div>
      </GalleryRow>
      <GalleryRow label={t("rows.listSection")}>
        <div className="w-full" data-testid="list-section">
          <ListSection title={t("samples.sectionTitle")} id="gallery-list-section">
            <RowList label={t("samples.sectionTitle")} lines="gap">
              {rows}
            </RowList>
          </ListSection>
        </div>
      </GalleryRow>
      <GalleryRow label={t("rows.listSectionCards")}>
        <div className="w-full" data-testid="list-section-cards">
          <ListSection title={t("samples.sectionTitleCards")} id="gallery-list-section-cards" loose>
            <RowList label={t("samples.sectionTitleCards")} lines="under" cards>
              {rows}
            </RowList>
          </ListSection>
        </div>
      </GalleryRow>
      <GalleryRow label={t("rows.rowEmoji")}>
        <RowEmoji emoji="🏠" />
        <RowEmoji emoji="🛒" />
      </GalleryRow>
      <GalleryRow label={t("rows.totalRow")}>
        <div className="w-full" data-testid="total-row">
          <Card>
            <TotalRow label={t("samples.total")} amount={formatMoney(123450)} />
          </Card>
        </div>
      </GalleryRow>
    </GallerySection>
  );
}
