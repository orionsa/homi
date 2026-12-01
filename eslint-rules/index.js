/**
 * Homi's own lint rules, registered in eslint.config.mjs as the "homi" plugin.
 * Each rule file explains what it checks and why.
 */
import noLiteralJsxText from "./no-literal-jsx-text.js";
import noPhysicalDirection from "./no-physical-direction.js";

const plugin = {
  meta: { name: "eslint-plugin-homi" },
  rules: {
    "no-literal-jsx-text": noLiteralJsxText,
    "no-physical-direction": noPhysicalDirection,
  },
};

export default plugin;
