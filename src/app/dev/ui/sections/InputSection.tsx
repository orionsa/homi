"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Input, SuggestingTextArea, TextArea } from "@/ui";

import { GallerySection, GalleryRow } from "./GallerySection";

/**
 * Input: empty with a hint and "₪", filled, with an error, and disabled;
 * TextArea for several lines; SuggestingTextArea, empty and with an error.
 */
export function InputSection() {
  const t = useTranslations("gallery");
  const demo = useTranslations("home.demo");
  return (
    <GallerySection code="Input" name={t("components.input")}>
      <GalleryRow label={t("rows.states")}>
        <div className="flex w-full flex-col gap-4">
          <Input
            label={demo("amountLabel")}
            hint={demo("amountHint")}
            startAdornment="₪"
            inputMode="decimal"
          />
          <Input label={t("samples.name")} defaultValue={t("samples.nameValue")} />
          <Input
            label={t("samples.email")}
            type="email"
            defaultValue="dana@"
            error={t("samples.emailError")}
          />
          <Input label={t("samples.house")} defaultValue={t("samples.houseValue")} disabled />
          <TextArea label={t("samples.note")} hint={t("samples.noteHint")} maxLength={2000} />
        </div>
      </GalleryRow>
      <GalleryRow label={t("rows.manyLines")}>
        <div className="flex w-full flex-col gap-4">
          <ManyLines />
          <SuggestingTextArea
            label={t("samples.lines")}
            error={t("samples.linesError")}
            value={t("samples.linesValue")}
            onChange={() => {}}
            suggestions={[]}
            onPick={() => {}}
            submitLabel={t("samples.addLines", { count: 1 })}
            onSubmit={() => {}}
            busy
          />
        </div>
      </GalleryRow>
    </GallerySection>
  );
}

/** Suggests three names; a picked one replaces its line, and the button empties the field. */
function ManyLines() {
  const t = useTranslations("gallery");
  const [text, setText] = useState("");
  const [line, setLine] = useState("");
  const typed = line.trim().toLocaleLowerCase();
  const names = [t("samples.lineBread"), t("samples.lineBreadcrumbs"), t("samples.lineRice")];
  const suggestions =
    typed === "" ? [] : names.filter((name) => name.toLocaleLowerCase().includes(typed));
  const count = text.split("\n").filter((each) => each.trim() !== "").length;
  return (
    <SuggestingTextArea
      label={t("samples.lines")}
      hint={t("samples.linesHint")}
      value={text}
      onChange={setText}
      suggestions={suggestions}
      onPick={(index, at) =>
        setText((before) => before.split("\n").with(at, suggestions[index]!).join("\n"))
      }
      onLineChange={setLine}
      submitLabel={t("samples.addLines", { count })}
      submitDisabled={count === 0}
      onSubmit={() => setText("")}
    />
  );
}
