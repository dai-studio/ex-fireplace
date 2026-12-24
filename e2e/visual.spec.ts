import { expect, test } from '@playwright/test';
import { strings } from '../src/strings';

// T-5. After an intended change of look, run `npm run e2e:approve` and check the new pictures.
for (const [width, height] of [
  [390, 844],
  [1440, 900],
  [3440, 1440],
] as const) {
  for (const intensity of [0.05, 0.5, 1]) {
    test(`${width}x${height} at intensity ${intensity} looks as approved`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto(`http://localhost:4174/?seed=1&freeze=4&intensity=${intensity}`);
      await expect(page.locator('#fire.lit')).toHaveCSS('opacity', '1');
      expect(
        await page.evaluate(
          () =>
            (window as unknown as { fireApp: { view: { graphics: string } } }).fireApp.view
              .graphics,
        ),
      ).toContain('SwiftShader');
      await expect(page).toHaveScreenshot(`${width}x${height}-${intensity}.png`, {
        maxDiffPixelRatio: 0.01,
      });
    });
  }
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`the stove at ${width}x${height} looks as approved`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('http://localhost:4174/?seed=1&freeze=4&intensity=0.8');
    await expect(page.locator('#fire.lit')).toHaveCSS('opacity', '1');
    await page.keyboard.type('alan');
    await expect(page.locator('#fire.lit')).toHaveAttribute('aria-label', strings.stoveLabel);
    await expect(page.locator('#fire.lit')).toHaveCSS('opacity', '1');
    await expect(page).toHaveScreenshot(`stove-${width}x${height}.png`, {
      maxDiffPixelRatio: 0.01,
    });
  });
}
