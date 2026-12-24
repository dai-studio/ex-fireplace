import { expect, test } from '@playwright/test';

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
