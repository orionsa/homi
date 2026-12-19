"use client";

import { useTranslations } from "next-intl";

import { DocumentRow, FileRow, toast } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";
import { sampleMembers } from "./sample-people";

// Spec 010, T007: the document row, in each renewal state. Sample data only.

/** DocumentRow: taken, open pool, waiting for a new date, cancelled, on its way, later and expired. */
export function DocumentRowSection() {
  const t = useTranslations("gallery");
  const documents = useTranslations("documents");
  const [dana, sam, noa] = sampleMembers;
  const firstName = (name: string) => name.split(" ")[0]!;
  const member = (person: (typeof sampleMembers)[number], former = false) => ({
    kind: "member" as const,
    name: person.name,
    color: person.color,
    label: former
      ? documents("row.former", { name: firstName(person.name) })
      : firstName(person.name),
  });
  const car = {
    kind: "car" as const,
    label: t("samples.documentCar"),
    carLabel: documents("row.car"),
  };
  const href = "#gallery-DocumentRow";
  const inDays = (count: number) => documents("row.inDays", { count });
  return (
    <GallerySection code="DocumentRow" name={t("components.documentRow")}>
      <GalleryRow label={t("rows.documentRows")}>
        <ul className="flex w-full flex-col">
          <li>
            <DocumentRow
              href={href}
              name={t("samples.documentCarTest")}
              typeLabel={documents("types.car_test")}
              owner={car}
              expiresOn="31/12/2026"
              distance={inDays(12)}
              state={{
                label: documents("row.hasIt", { name: firstName(dana!.name) }),
                tone: "info",
              }}
            />
          </li>
          <li>
            <DocumentRow
              href={href}
              name={t("samples.documentPassport")}
              typeLabel={documents("types.passport")}
              owner={member(noa!)}
              expiresOn="21/12/2026"
              distance={inDays(2)}
              state={{ label: documents("row.open"), tone: "accent" }}
            />
          </li>
          <li>
            <DocumentRow
              href={href}
              name={t("samples.documentHomeInsurance")}
              typeLabel={documents("types.insurance")}
              expiresOn="19/12/2026"
              distance={documents("row.today")}
              urgent
              state={{ label: documents("row.waitingForDate"), tone: "warning" }}
            />
          </li>
          <li>
            <DocumentRow
              href={href}
              name={t("samples.documentLicence")}
              typeLabel={documents("types.licence")}
              owner={member(sam!, true)}
              expiresOn="10/01/2027"
              distance={inDays(22)}
              state={{ label: documents("row.cancelled"), tone: "neutral" }}
            />
          </li>
          <li>
            <DocumentRow
              href={href}
              name={t("samples.documentIdCard")}
              typeLabel={documents("types.id_card")}
              owner={member(dana!)}
              expiresOn="20/12/2026"
              distance={inDays(1)}
              state={{ label: documents("row.due"), tone: "neutral" }}
            />
          </li>
          <li>
            <DocumentRow
              href={href}
              name={t("samples.documentFridge")}
              typeLabel={documents("types.warranty")}
              expiresOn="30/06/2027"
              distance={inDays(193)}
            />
          </li>
          <li>
            <DocumentRow
              href={href}
              name={t("samples.documentOldWarranty")}
              typeLabel={documents("types.warranty")}
              expiresOn="16/12/2026"
              distance={documents("row.expiredAgo", { count: 3 })}
              urgent
              state={{ label: documents("row.open"), tone: "accent" }}
            />
          </li>
        </ul>
      </GalleryRow>
    </GallerySection>
  );
}

/** FileRow: a PDF with Open, Replace and Remove, and a photo with Open only. Sample files only. */
export function FileRowSection() {
  const t = useTranslations("gallery");
  const file = useTranslations("documents.file");
  const tapped = (label: string) => () => toast({ message: label });
  return (
    <GallerySection code="FileRow" name={t("components.fileRow")}>
      <GalleryRow label={t("rows.fileRows")}>
        <div className="flex w-full flex-col gap-3">
          <FileRow
            kind="pdf"
            name={t("samples.filePdf")}
            size="1.2 MB"
            open={{ label: file("open"), href: "#gallery-FileRow" }}
            replace={{ label: file("replace"), onReplace: tapped(file("replace")) }}
            remove={{ label: file("remove"), onRemove: tapped(file("remove")) }}
          />
          <FileRow
            kind="photo"
            name={t("samples.filePhoto")}
            size="240 KB"
            open={{ label: file("open"), href: "#gallery-FileRow" }}
          />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}
