/**
 * homi/no-physical-direction (spec 001, FR-010).
 *
 * Every screen must mirror between right-to-left (Hebrew) and left-to-right
 * (English), so layout uses start/end, never left/right:
 *   ml-2 → ms-2, pr-4 → pe-4, left-0 → start-0, text-right → text-end,
 *   border-l → border-s, rounded-r → rounded-e, float-left → float-start.
 * Inline styles likewise: marginLeft → marginInlineStart, and so on.
 *
 * Checks class strings in className and inside cn(), clsx(), cva(), tv() and
 * twMerge() calls, plus inline style objects.
 */

const CLASS_HELPERS = new Set(["cn", "clsx", "cva", "tv", "twMerge"]);

// A physical class, after variants (md:, hover:), "!" and "-" are removed.
const PHYSICAL_CLASS =
  /^(?:(?:scroll-)?[mp][lr](?:-|$)|(?:left|right)-|border-[lr](?:-|$)|rounded-(?:[lr]|[tb][lr])(?:-|$)|text-(?:left|right)$|(?:float|clear)-(?:left|right)$)/;

const LOGICAL_HINT = {
  ml: "ms",
  mr: "me",
  pl: "ps",
  pr: "pe",
  left: "start",
  right: "end",
  "text-left": "text-start",
  "text-right": "text-end",
  "border-l": "border-s",
  "border-r": "border-e",
  "rounded-l": "rounded-s",
  "rounded-r": "rounded-e",
};

const PHYSICAL_STYLE = {
  marginLeft: "marginInlineStart",
  marginRight: "marginInlineEnd",
  paddingLeft: "paddingInlineStart",
  paddingRight: "paddingInlineEnd",
  left: "insetInlineStart",
  right: "insetInlineEnd",
  borderLeft: "borderInlineStart",
  borderRight: "borderInlineEnd",
  borderLeftWidth: "borderInlineStartWidth",
  borderRightWidth: "borderInlineEndWidth",
  borderLeftColor: "borderInlineStartColor",
  borderRightColor: "borderInlineEndColor",
  borderTopLeftRadius: "borderStartStartRadius",
  borderTopRightRadius: "borderStartEndRadius",
  borderBottomLeftRadius: "borderEndStartRadius",
  borderBottomRightRadius: "borderEndEndRadius",
};

/** The class name without variants (md:hover:), important marks or a minus sign. */
export function baseClass(token) {
  const withoutVariants = token.slice(token.lastIndexOf(":") + 1);
  return withoutVariants.replace(/^!/, "").replace(/!$/, "").replace(/^-/, "");
}

export function physicalClasses(text) {
  return text.split(/\s+/).filter((token) => token && PHYSICAL_CLASS.test(baseClass(token)));
}

function hintFor(token) {
  const base = baseClass(token);
  const key =
    Object.keys(LOGICAL_HINT)
      .sort((a, b) => b.length - a.length)
      .find((k) => base === k || base.startsWith(`${k}-`)) ?? "";
  return key ? ` Use ${base.replace(key, LOGICAL_HINT[key])} instead.` : " Use start/end instead.";
}

/** @type {import('eslint').Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: { description: "Use start/end (logical) directions so layouts mirror in RTL." },
    schema: [],
    messages: {
      physicalClass: '"{{token}}" is a left/right class and won\'t mirror in Hebrew.{{hint}}',
      physicalStyle:
        '"{{name}}" is a left/right style and won\'t mirror in Hebrew. Use {{logical}} instead.',
      physicalAlign: 'textAlign "{{value}}" won\'t mirror in Hebrew. Use "start" or "end" instead.',
    },
  },
  create(context) {
    function checkText(node, text) {
      for (const token of physicalClasses(text)) {
        context.report({ node, messageId: "physicalClass", data: { token, hint: hintFor(token) } });
      }
    }

    /** Finds every string inside an expression (conditionals, arrays, objects, calls). */
    function checkStrings(node) {
      if (!node) return;
      switch (node.type) {
        case "Literal":
          if (typeof node.value === "string") checkText(node, node.value);
          return;
        case "TemplateLiteral":
          node.quasis.forEach((quasi) => checkText(quasi, quasi.value.cooked ?? ""));
          node.expressions.forEach(checkStrings);
          return;
        case "JSXExpressionContainer":
          return checkStrings(node.expression);
        case "ConditionalExpression":
          checkStrings(node.consequent);
          return checkStrings(node.alternate);
        case "LogicalExpression":
        case "BinaryExpression":
          checkStrings(node.left);
          return checkStrings(node.right);
        case "ArrayExpression":
          return node.elements.forEach(checkStrings);
        case "ObjectExpression":
          return node.properties.forEach((p) => {
            if (p.type === "Property") {
              checkStrings(p.value);
              // clsx({ "ml-2": active }) puts classes in keys.
              if (p.key.type === "Literal") checkStrings(p.key);
            }
          });
        case "CallExpression":
          return node.arguments.forEach(checkStrings);
        default:
          return;
      }
    }

    function checkStyle(object) {
      if (object?.type !== "ObjectExpression") return;
      for (const p of object.properties) {
        if (p.type !== "Property") continue;
        const name = p.key.type === "Identifier" ? p.key.name : p.key.value;
        if (Object.hasOwn(PHYSICAL_STYLE, name)) {
          context.report({
            node: p.key,
            messageId: "physicalStyle",
            data: { name, logical: PHYSICAL_STYLE[name] },
          });
        }
        if (
          name === "textAlign" &&
          p.value.type === "Literal" &&
          (p.value.value === "left" || p.value.value === "right")
        ) {
          context.report({
            node: p.value,
            messageId: "physicalAlign",
            data: { value: p.value.value },
          });
        }
      }
    }

    return {
      JSXAttribute(node) {
        const name = node.name.name;
        if (name === "className" || name === "class") checkStrings(node.value);
        if (name === "style" && node.value?.type === "JSXExpressionContainer") {
          checkStyle(node.value.expression);
        }
      },
      CallExpression(node) {
        if (node.callee.type === "Identifier" && CLASS_HELPERS.has(node.callee.name)) {
          // Skip calls inside className: the JSXAttribute handler already checks them.
          const inClassName = context.sourceCode
            .getAncestors(node)
            .some(
              (a) =>
                a.type === "JSXAttribute" &&
                (a.name.name === "className" || a.name.name === "class"),
            );
          if (!inClassName) checkStrings(node);
        }
      },
    };
  },
};

export default rule;
