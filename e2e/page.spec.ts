import { expect, test } from '@playwright/test';
import { strings } from '../src/strings';
import { findViolations } from './helpers';

const background = 'rgb(26, 16, 20)'; // palette.background

test('opens on a warm background with no errors', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => {
    // Chromium's software renderer comments on the test reading the canvas.
    if (m.text().includes('GL Driver Message')) return;
    // Firefox notes once that smoothing of three.js shadow edges may vary between graphics cards.
    if (m.text().includes('Depth texture comparison requests')) return;
    if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(e.message));

  await page.goto('/');
  await expect(page).toHaveTitle(strings.title);
  await expect(page.locator('body')).toHaveCSS('background-color', background);
  await expect(page.getByRole('img', { name: strings.canvasLabel })).toBeVisible();
  expect(problems).toEqual([]);
});

test('has no accessibility violations', async ({ page }) => {
  await page.goto('/');
  expect(await findViolations(page)).toEqual([]);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the still picture and explains itself', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('body')).toHaveCSS('background-color', background);
    // Playwright's text search skips <noscript>, so select the element.
    await expect(
      page.getByRole('link', { name: `${strings.builtWith} ${strings.maker}` }),
    ).toHaveAttribute('href', 'https://dai.studio');
    const message = page.locator('noscript p');
    await expect(message).toBeVisible();
    await expect(message).toHaveText(strings.noScript);
    await expect(page.getByRole('img', { name: strings.stillLabel })).toBeVisible();
  });
});

for (const [width, height] of [
  [1440, 900],
  [320, 568],
] as const) {
  test(`credits DAI Studio at the top right, clear of the controls, at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const credit = page.getByRole('button', { name: `${strings.builtWith} ${strings.maker}` });
    await expect(credit).toBeVisible();
    await expect(credit).toHaveAttribute('href', 'https://dai.studio');
    await expect(credit).toHaveAttribute('target', '_blank');
    const box = await credit.boundingBox();
    const controls = await page.getByRole('group', { name: strings.controls }).boundingBox();
    if (!box || !controls) throw new Error('The credit or the controls have no size.');
    expect(width - box.x - box.width).toBeCloseTo(width > 560 ? 12 : 8, 0);
    expect(box.y + box.height).toBeLessThan(controls.y);
  });
}
