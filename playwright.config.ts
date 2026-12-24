import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4173';
const testUrl = 'http://localhost:4174';
const visual = '**/visual.spec.ts';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: url },
  // One set of approved pictures for every computer; the software renderer draws alike on each.
  snapshotPathTemplate: 'e2e/pictures/{arg}{ext}',
  projects: [
    { name: 'chromium', testIgnore: visual, use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', testIgnore: visual, use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', testIgnore: visual, use: { ...devices['Desktop Safari'] } },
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
