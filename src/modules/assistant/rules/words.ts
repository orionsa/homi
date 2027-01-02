import { createTranslator } from "next-intl";

import type { Language } from "@/modules/identity";

import en from "../../../../messages/en.json";
import he from "../../../../messages/he.json";

/** The bot's words in one language: messages/*.json, as on every screen. */
export const wordsIn = (language: Language) =>
  createTranslator({ locale: language, messages: language === "he" ? he : en });

export type Words = ReturnType<typeof wordsIn>;
