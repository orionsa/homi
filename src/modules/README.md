# Modules

Business code lives here, one folder per module (`identity`, `tasks`, `finance`, `shopping`, `documents`, `notifications`, `google`). Code outside a module may import only its `index.ts` (as `@/modules/<module>`); everything else in the folder is private to that module, and `npm run check:boundaries` fails on any other import, naming the file.

Also checked: `src/ui` never imports a module, and no files import each other in a circle. The rules and their reasons are in [.dependency-cruiser.cjs](../../.dependency-cruiser.cjs); the module layout is in [docs/architecture/architecture.md](../../docs/architecture/architecture.md#module-structure).
