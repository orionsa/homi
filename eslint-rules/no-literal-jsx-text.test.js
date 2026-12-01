import rule from "./no-literal-jsx-text.js";
import { ruleTester } from "./setup-rule-tester.js";

ruleTester.run("FR-009 no-literal-jsx-text", rule, {
  valid: [
    "<p>{t('home.title')}</p>",
    "<p>{count}</p>",
    // No letters: numbers, punctuation and symbols are fine.
    "<p>12 / 30 · {total} ₪ — !</p>",
    "<p>   </p>",
    '<img alt={t("logo")} />',
    '<div className="text-start" data-testid="home" />',
    // Exact text allowed by the config (the app's name).
    { code: "<h1>Homi</h1>", options: [{ allowedText: ["Homi"] }] },
  ],
  invalid: [
    { code: "<p>Hello</p>", errors: [{ messageId: "literalText" }] },
    { code: "<p>שלום</p>", errors: [{ messageId: "literalText" }] },
    { code: '<p>{"Hello"}</p>', errors: [{ messageId: "literalText" }] },
    { code: "<p>{`Hello`}</p>", errors: [{ messageId: "literalText" }] },
    { code: "<><b>Total:</b> {sum}</>", errors: [{ messageId: "literalText" }] },
    { code: '<img alt="Logo" />', errors: [{ messageId: "literalAttribute" }] },
    { code: '<input placeholder="Search" />', errors: [{ messageId: "literalAttribute" }] },
    { code: '<button aria-label={"Close"} />', errors: [{ messageId: "literalAttribute" }] },
    { code: "<h1>Homi app</h1>", options: [{ allowedText: ["Homi"] }], errors: 1 },
  ],
});
