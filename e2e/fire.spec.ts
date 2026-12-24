import { expect, type Page, test } from '@playwright/test';

/** The controls fade by themselves, which would look like a moving fire. */
const fireOnly = '#controls { display: none !important }';
const testBuild = 'http://localhost:4174';

async function picture(page: Page, url: string) {
  await page.goto(url);
  const canvas = page.locator('#fire.lit');
  await expect(canvas).toHaveCSS('opacity', '1');
  return canvas.screenshot({ style: fireOnly });
}

test('the same test options give the same picture', async ({ page }) => {
  const first = await picture(page, `${testBuild}/?seed=1&freeze=3&intensity=0.8`);
  const again = await picture(page, `${testBuild}/?seed=1&freeze=3&intensity=0.8`);
  const later = await picture(page, `${testBuild}/?seed=1&freeze=3.5&intensity=0.8`);
  expect(again.equals(first)).toBe(true);
  expect(later.equals(first)).toBe(false);
});

test('the production build keeps moving and ignores test options', async ({ page }) => {
  const first = await picture(page, '/?seed=1&freeze=3&intensity=0.8');
  await page.waitForTimeout(500);
  const later = await page.locator('#fire').screenshot({ style: fireOnly });
  expect(later.equals(first)).toBe(false);
});
