"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { ShoppingItemRow, toast } from "@/ui";

import { GalleryRow, GallerySection } from "./GallerySection";
import { sampleMembers } from "./sample-people";

// Spec 005, T007: the shopping item row. Sample data only.

/** ShoppingItemRow: on the list and in shopping mode, with and without details. */
export function ShoppingItemRowSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  const item = useTranslations("shopping.item");
  const [dana, sam] = sampleMembers;
  const [milk, setMilk] = useState(false);
  const [bread, setBread] = useState(true);
  const addedBy = (member: { name: string; color: (typeof sampleMembers)[number]["color"] }) => ({
    ...member,
    label: item("addedBy", { name: member.name.split(" ")[0]! }),
  });
  // In the app this opens the item's sheet.
  const open = (name: string) => () => toast({ message: item("edit", { name }) });
  const tomatoes = t("samples.tomatoes");
  return (
    <GallerySection code="ShoppingItemRow" name={t("components.shoppingItemRow")}>
      <GalleryRow label={t("rows.shoppingList")}>
        <ul className="flex w-full flex-col">
          <li>
            <ShoppingItemRow
              mode="list"
              name={tomatoes}
              quantity={t("samples.tomatoesQuantity")}
              note={t("samples.tomatoesNote")}
              notMustLabel={item("notMust")}
              addedBy={addedBy(dana!)}
              onOpen={open(tomatoes)}
              openLabel={item("edit", { name: tomatoes })}
            />
          </li>
          <li>
            <ShoppingItemRow
              mode="list"
              name={t("samples.longItem")}
              quantity="6"
              carriedOverLabel={item("carriedOver")}
              addedBy={addedBy(sam!)}
              onOpen={open(t("samples.longItem"))}
              openLabel={item("edit", { name: t("samples.longItem") })}
            />
          </li>
          <li>
            <ShoppingItemRow
              mode="list"
              name={demo("eggs")}
              onOpen={open(demo("eggs"))}
              openLabel={item("edit", { name: demo("eggs") })}
            />
          </li>
          <li>
            <ShoppingItemRow
              mode="list"
              name={demo("bread")}
              quantity="2"
              onOpen={open(demo("bread"))}
              openLabel={item("edit", { name: demo("bread") })}
              disabled
            />
          </li>
        </ul>
      </GalleryRow>
      <GalleryRow label={t("rows.shoppingMode")}>
        <ul className="flex w-full flex-col">
          <li>
            <ShoppingItemRow
              mode="shop"
              checked={milk}
              onCheckedChange={setMilk}
              name={demo("milk")}
              quantity="2"
              notMustLabel={item("notMust")}
              carriedOverLabel={item("carriedOver")}
              addedBy={addedBy(dana!)}
              onOpen={open(demo("milk"))}
              openLabel={item("edit", { name: demo("milk") })}
            />
          </li>
          <li>
            <ShoppingItemRow
              mode="shop"
              checked={bread}
              onCheckedChange={setBread}
              name={demo("bread")}
              onOpen={open(demo("bread"))}
              openLabel={item("edit", { name: demo("bread") })}
            />
          </li>
          <li>
            <ShoppingItemRow
              mode="shop"
              checked={false}
              onCheckedChange={() => {}}
              name={demo("eggs")}
              note={t("samples.tomatoesNote")}
              onOpen={open(demo("eggs"))}
              openLabel={item("edit", { name: demo("eggs") })}
              disabled
            />
          </li>
        </ul>
      </GalleryRow>
    </GallerySection>
  );
}
