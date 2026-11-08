# ADR 0002: TypeScript 5.9 and Playwright 1.63 pins

- **Status:** Accepted (2026-11-08, B01)
- **Context:** TypeScript 7.0 is the latest release, but typescript-eslint 8.72 supports TypeScript `<6.1`. This development environment ships Chromium for Playwright 1.63.
- **Decision:** pin **typescript 5.9.3** and **@playwright/test 1.63.0**. All versions are exact (`--save-exact`).
- **Consequences:** lint works with full type information, and local e2e runs on the preinstalled browser (CI installs its own matching browser). Revisit TypeScript 7 when typescript-eslint supports it, in a dedicated upgrade batch.
