/**
 * Module boundary rules (constitution II; spec 001, AC-2.5; decision #22).
 *
 * A module (src/modules/<name>/) is used from outside only through its
 * index.ts. Everything else in the module is private to it.
 *
 * Run: npm run check:boundaries
 * Each rule's `comment` is what you see when it fails.
 */

/** Any file in a module except its index.ts. */
const MODULE_INTERNALS = "^src/modules/[^/]+/.+";
const MODULE_INDEX = "^src/modules/[^/]+/index\\.ts$";

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "module-internals-from-outside",
      severity: "error",
      comment:
        'Code outside src/modules imports a module\'s private file. Import from src/modules/<module>/index.ts ("@/modules/<module>") instead.',
      from: { pathNot: "^src/modules/" },
      to: { path: MODULE_INTERNALS, pathNot: MODULE_INDEX },
    },
    {
      name: "module-internals-from-another-module",
      severity: "error",
      comment:
        "A module imports another module's private file. Import from that module's index.ts instead; if it's missing something, add it there.",
      // $1 is the importing module's name, so a module may use its own files.
      from: { path: "^src/modules/([^/]+)/" },
      to: { path: MODULE_INTERNALS, pathNot: ["^src/modules/$1/", MODULE_INDEX] },
    },
    {
      name: "ui-imports-module",
      severity: "error",
      comment:
        "src/ui is the shared component library and must not depend on business modules. Pass the data in as props instead.",
      from: { path: "^src/ui/" },
      to: { path: "^src/modules/" },
    },
    {
      name: "no-circular",
      severity: "error",
      comment:
        "These files import each other in a circle, which makes the order of loading unpredictable. Move the shared part into its own file, or call one side from the other only.",
      from: { path: "^src/" },
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    // Resolve "@/..." the same way TypeScript does.
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      extensions: [".ts", ".tsx", ".js", ".mjs", ".cjs", ".json"],
    },
  },
};
