import { defineConfig, devices } from '@playwright/test';

// WebGL runs on the software rasterizer (SwiftShader) in headless CI.
const webglArgs = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
// Firefox's counterpart: headless on a machine without a GPU it has no WebGL ("Last Light needs WebGL 2"
// in B58's first CI runs), so where there is a display (CI runs the suite under Xvfb) it runs headed on
// Mesa's software GL, and these prefs keep it from turning WebGL off on that renderer.
const firefoxWebgl = { 'webgl.force-enabled': true, 'webgl.disabled': false, 'webgl.enable-webgl2': true };

export default defineConfig({
  testDir: 'tests',
  testMatch: ['e2e/**/*.spec.ts', 'perf/**/*.spec.ts', 'visual/**/*.spec.ts', 'browsers/**/*.spec.ts'], // the desktop project; the others set their own
  snapshotPathTemplate: '{testDir}/visual/__screenshots__/{arg}{ext}',
  // 10 s (not 5): a slow CI runner or one core needs longer for a stable screenshot or a menu to settle.
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: 'disabled' } },
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    // The offline worker (B55) stays out of the way: no test sees a cached build. tests/e2e/offline.spec.ts allows it.
    serviceWorkers: 'block',
    // Tests start past the first-launch content warning; tests/e2e/ui.spec.ts clears this to test it.
    storageState: {
      cookies: [],
      origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'last-light.settings', value: '{"contentWarningSeen":true}' }] }],
    },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { args: webglArgs } } },
    // Mobile (M1, MOBILE_PLAN §9): an iPhone 13 Pro Max in landscape on Chromium (real multi-touch through
    // the DevTools protocol) and an iPhone 17 Pro Max in landscape on WebKit (Safari's engine; single taps).
    {
      name: 'mobile-chromium',
      testMatch: 'mobile/**/*.spec.ts',
      use: { ...devices['iPhone 13 Pro Max landscape'], browserName: 'chromium', launchOptions: { args: webglArgs } },
    },
    { name: 'mobile-webkit', testMatch: 'mobile/**/*.spec.ts', use: { ...devices['iPhone 17 Pro Max landscape'] } },
    // The browser matrix (B58): the smoke run on desktop Safari's engine and on Firefox. Firefox runs
    // where it's installed (CI installs it; set FIREFOX=1 to run it locally once installed).
    { name: 'webkit', testMatch: 'browsers/**/*.spec.ts', use: { ...devices['Desktop Safari'] } },
    ...(process.env.CI || process.env.FIREFOX
      ? [
          {
            name: 'firefox',
            testMatch: 'browsers/**/*.spec.ts',
            use: { ...devices['Desktop Firefox'], headless: !process.env.DISPLAY, launchOptions: { firefoxUserPrefs: firefoxWebgl } },
          },
        ]
      : []),
  ],
  webServer: { command: 'npm run preview', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI, timeout: 60_000 },
});
