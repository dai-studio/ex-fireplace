import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4173';
const testUrl = 'http://localhost:4174';
/** Small, so that machines without a graphics card draw it quickly. */
const viewport = { width: 800, height: 600 };
const visual = '**/visual.spec.ts';
const long = '**/long/**';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  // Software drawing already uses every processor core.
  ...(process.env.CI && { workers: 1 }),
  fullyParallel: true,
  // CI machines draw without a graphics card, which is slow.
  timeout: process.env.CI ? 120_000 : 30_000,
  expect: { timeout: process.env.CI ? 30_000 : 5_000 },
  reporter: 'list',
  use: { baseURL: url },
  // One set of approved pictures for every computer; the software renderer draws alike on each.
  snapshotPathTemplate: 'e2e/pictures/{arg}{ext}',
  projects: [
    {
      name: 'chromium',
      testIgnore: [visual, long],
      use: { ...devices['Desktop Chrome'], viewport },
    },
    {
      name: 'firefox',
      testIgnore: [visual, long],
      use: {
        ...devices['Desktop Firefox'],
        viewport,
        // Firefox tests the graphics driver at every start, and on CI machines that can fail.
        launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true } },
      },
    },
    { name: 'webkit', testIgnore: [visual, long], use: { ...devices['Desktop Safari'], viewport } },
    {
      name: 'visual',
      testMatch: visual,
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
      },
    },
  ],
  // Vite allows one preview server per project unless told otherwise; these use separate folders.
  // 4173 serves the production build the way Cloudflare does, headers included. 4174 serves the test build, which accepts test options.
  webServer: [
    {
      command: 'npm run preview:cloudflare -- --port 4173',
      url,
    },
    {
      command:
        'npm run build:test && npm run preview -- --outDir dist-test --port 4174 --strictPort --bypass-lock',
      url: testUrl,
    },
  ],
});
