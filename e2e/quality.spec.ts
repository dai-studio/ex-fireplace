import { type BrowserContext, expect, type Page, test } from '@playwright/test';

const url = 'http://localhost:4174/?seed=1&freeze=3&intensity=0.8';

async function open(context: BrowserContext, settings: object) {
  const page = await context.newPage();
  await page.addInitScript(
    (value) => localStorage.setItem('fireplace.settings', value),
    JSON.stringify({ version: 1, ...settings }),
  );
  await page.goto(url);
  await expect(page.locator('#fire.lit')).toHaveCSS('opacity', '1');
  return page;
}

const stats = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { fireApp: { stats(): { triangles: number; drawCalls: number } } }
    ).fireApp.stats(),
  );

test('every quality level draws within the scene budget', async ({ context }) => {
  const pictures: Awaited<ReturnType<Page['screenshot']>>[] = [];
  for (const quality of ['high', 'medium', 'low']) {
    const page = await open(context, { quality });
    const { triangles, drawCalls } = await stats(page);
    expect(triangles).toBeGreaterThan(5000);
    expect(triangles).toBeLessThanOrEqual(25_000);
    expect(drawCalls).toBeLessThanOrEqual(60);
    pictures.push(await page.screenshot());
    await page.close();
  }
  const [high, medium, low] = pictures;
  expect(high && low && high.equals(low)).toBe(false);
  expect(medium && low && medium.equals(low)).toBe(false);
});

test('reduced motion follows the system unless the settings say otherwise', async ({ browser }) => {
  const calm = await browser.newContext({ reducedMotion: 'reduce' });
  const lively = await browser.newContext({ reducedMotion: 'no-preference' });
  const shoot = async (context: BrowserContext, motion: string) => {
    const page = await open(context, { quality: 'low', motion });
    const picture = await page.screenshot();
    await page.close();
    return picture;
  };
  const reduced = await shoot(calm, 'system');
  const full = await shoot(lively, 'system');
  expect(reduced.equals(full)).toBe(false);
  expect((await shoot(lively, 'reduced')).equals(reduced)).toBe(true);
  expect((await shoot(calm, 'full')).equals(full)).toBe(true);
  await calm.close();
  await lively.close();
});
