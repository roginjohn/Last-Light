# ADR 0005: Content as JSON files validated with valibot

- **Status:** Accepted (B04, 2026-11-08)

## Context
BUILD_PLAN.md §1 says "content is data": items, zombies, loot and balance numbers must be editable without touching code, and a bad edit must fail CI. ADR 0001 picked valibot for schemas. This batch had to decide the file format and when validation runs.

## Decision
1. **JSON files**, one folder per collection (`items/`, `weapons/`, `zombies/`, `loot/`, `spawns/`), each file an array of entries; balance is one object per file in `balance/`. JSON can't contain logic, diffs cleanly, and can be read by any tool (a future tuning panel or map editor) without a TypeScript toolchain.
2. **valibot strict objects**: unknown fields are errors, so a misspelled key can't silently fall back to a default.
3. **Cross-references are checked in code** (`validate.ts`), after the schemas, and every problem is reported in one run with its file and field path.
4. **Validation runs three times:** `npm run content` reads the files from disk (CI, `verify`, `maint`); unit tests run it on fixtures; and the game validates the bundled files at startup, so a bad file can't reach players even if CI were skipped. It runs once per page load over a few kilobytes of data.
   - **Since the audit (ADR 0028)** the third run happens when the game is bundled, not in the browser: a Vite plugin validates the files and serves them with defaults filled in, so a bad file fails the build, the dev server and the tests, and the schemas don't load at startup.
5. Features receive `content` through `FeatureContext` instead of importing it, so tests can pass other data.

## Consequences
- Adding an item, zombie or loot table is a data-only change (covered by a unit test).
- A new kind of content needs a schema and a line in `validate.ts`.
- JSON has no comments; field documentation lives on the schemas.
- valibot (about 5 kB brotli) ships in the game bundle; it's also needed for save validation from B21.
