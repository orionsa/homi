/**
 * homi/no-literal-jsx-text (spec 001, FR-009).
 *
 * All text people see comes from the message files (Hebrew and English), never
 * typed straight into a screen. This fails on:
 *   <p>Hello</p>, <p>{"Hello"}</p>, <img alt="Logo" />, placeholder="Search"
 * and allows text without letters (numbers, punctuation, symbols) and any
 * exact text listed in the `allowedText` option (for example the app's name).
 */

// Attributes whose text is shown or read aloud to people.
const TEXT_ATTRIBUTES = new Set([
  "alt",
  "title",
  "placeholder",
  "aria-label",
  "aria-description",
  "aria-placeholder",
  "aria-roledescription",
  "aria-valuetext",
]);

const HAS_LETTER = /\p{L}/u;

/** @type {import('eslint').Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: { description: "Text shown to people must come from the message files (i18n)." },
    schema: [
      {
        type: "object",
        properties: { allowedText: { type: "array", items: { type: "string" } } },
        additionalProperties: false,
      },
    ],
    messages: {
      literalText:
        'Text "{{text}}" is typed into the screen. Add it to messages/he.json and messages/en.json and use the translation instead.',
      literalAttribute:
        '{{attribute}}="{{text}}" is typed into the screen. Use a translated message instead.',
    },
  },
  create(context) {
    const allowed = new Set(context.options[0]?.allowedText ?? []);

    function isTranslatable(text) {
      const trimmed = text.trim();
      return HAS_LETTER.test(trimmed) && !allowed.has(trimmed);
    }

    function short(text) {
      const trimmed = text.trim().replace(/\s+/g, " ");
      return trimmed.length > 40 ? `${trimmed.slice(0, 40)}…` : trimmed;
    }

    function isJsxChild(node) {
      return node.parent?.type === "JSXElement" || node.parent?.type === "JSXFragment";
    }

    return {
      JSXText(node) {
        if (isTranslatable(node.value)) {
          context.report({ node, messageId: "literalText", data: { text: short(node.value) } });
        }
      },
      JSXExpressionContainer(node) {
        if (!isJsxChild(node)) return;
        const { expression } = node;
        const text =
          expression.type === "Literal" && typeof expression.value === "string"
            ? expression.value
            : expression.type === "TemplateLiteral"
              ? expression.quasis.map((q) => q.value.cooked ?? "").join(" ")
              : null;
        if (text !== null && isTranslatable(text)) {
          context.report({ node, messageId: "literalText", data: { text: short(text) } });
        }
      },
      JSXAttribute(node) {
        const attribute = node.name.name;
        if (!TEXT_ATTRIBUTES.has(attribute)) return;
        const value =
          node.value?.type === "JSXExpressionContainer" ? node.value.expression : node.value;
        if (
          value?.type === "Literal" &&
          typeof value.value === "string" &&
          isTranslatable(value.value)
        ) {
          context.report({
            node,
            messageId: "literalAttribute",
            data: { attribute, text: short(value.value) },
          });
        }
      },
    };
  },
};

export default rule;
