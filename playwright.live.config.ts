import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/** The tests that only read, against the deployed site: `npm run e2e:live`. */
export default defineConfig({
  ...base,
  testMatch: ['**/headers.spec.ts', '**/page.spec.ts'],
  use: { ...base.use, baseURL: process.env.SITE ?? 'https://fireplace.by.dai.studio' },
  projects: base.projects?.filter(({ name }) => name !== 'visual'),
  webServer: undefined,
});
