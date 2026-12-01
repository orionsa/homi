# Boundary check fixture

A tiny fake project used only by `tests/boundaries/boundaries.test.ts`. It breaks
each module boundary rule on purpose, so the test can prove the check catches it.
It's outside `src/`, so the real check never sees it, and TypeScript skips it.
