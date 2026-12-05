"use client";

import { useTranslations } from "next-intl";

import { Button, Card, EmptyState, ListChecks, Plus } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";

/** EmptyState: with an action, and without one. */
export function EmptyStateSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  return (
    <GallerySection code="EmptyState" name={t("components.emptyState")}>
      <GalleryRow label={t("rows.withAction")}>
        <Card>
          <EmptyState
            icon={ListChecks}
            title={demo("emptyTitle")}
            description={demo("emptyDescription")}
            action={
              <Button variant="primary" icon={Plus}>
                {demo("emptyAction")}
              </Button>
            }
          />
        </Card>
      </GalleryRow>
      <GalleryRow label={t("rows.withoutAction")}>
        <Card>
          <EmptyState
            icon={ListChecks}
            title={t("samples.noExpensesTitle")}
            description={t("samples.noExpensesDescription")}
          />
        </Card>
      </GalleryRow>
    </GallerySection>
  );
}
