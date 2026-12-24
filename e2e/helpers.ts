import type { Page } from '@playwright/test';

/**
 * Starts with low quality, unless the page has saved settings already. For tests of behaviour:
 * CI machines have no graphics card, and drawing slowly would hold up every click.
 */
export async function preferLowQuality(page: Page) {
  await page.addInitScript(() => {
    localStorage['fireplace.settings'] ??= JSON.stringify({ version: 1, quality: 'low' });
  });
}
