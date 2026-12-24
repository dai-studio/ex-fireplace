import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/** Slow measurements, run every night and before a release: `npm run e2e:long`. */
export default defineConfig({
  ...base,
  testDir: 'e2e/long',
  timeout: 60 * 60_000,
  projects: [{ name: 'long', use: { ...devices['Desktop Chrome'], channel: 'chromium' } }],
  webServer: Array.isArray(base.webServer) ? base.webServer.slice(1) : undefined,
});
