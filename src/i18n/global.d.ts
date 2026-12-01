import type messages from "../../messages/en.json";
import type { Locale } from "./locale";

// Typed translations: a misspelt message key, or a key missing from the
// messages files, fails type-checking instead of showing a raw key on screen.
declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}
