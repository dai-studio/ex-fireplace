import { expect, type Page, test } from '@playwright/test';
import { strings } from '../src/strings';
import { findViolations, preferLowQuality } from './helpers';

const badge = (page: Page) =>
  page.getByRole('button', { name: `${strings.builtWith} ${strings.maker}` });
const dialog = (page: Page) => page.getByRole('dialog', { name: strings.builtTitle });
const controls = (page: Page) => page.getByRole('group', { name: strings.controls });

async function open(page: Page) {
  await preferLowQuality(page);
  await page.goto('/');
  await expect(controls(page)).toBeVisible();
}

test('the badge shows how the site was built, in order, with links in new tabs', async ({
  page,
}) => {
  await open(page);
  await badge(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole('listitem')).toHaveCount(4);
  const links = await dialog(page)
    .getByRole('link')
    .evaluateAll((all) =>
      all.map((link) => [link.getAttribute('href'), link.getAttribute('target')]),
    );
  expect(links).toEqual(
    [
      'https://dai.studio/blog/ex-fireplace-v0-design',
      'https://dai.studio/blog/ex-fireplace-v1-design',
      'https://dai.studio/blog/ex-fireplace-v1-plan',
      'https://dai.studio/blog/ex-fireplace-v1-progress',
      'https://dai.studio',
      'https://about.dai.studio',
      'https://github.com/dai-studio/ex-fireplace',
    ].map((href) => [href, '_blank']),
  );
  expect(await findViolations(page)).toEqual([]);
});

test('the dialog closes by button, Escape and a click outside, and returns focus', async ({
  page,
}) => {
  await open(page);
  for (const close of [
    () => dialog(page).getByRole('button', { name: strings.close }).click(),
    () => page.keyboard.press('Escape'),
    () => page.mouse.click(5, 5),
  ]) {
    await badge(page).click();
    await expect(dialog(page)).toBeVisible();
    await close();
    await expect(dialog(page)).toBeHidden();
    await expect(badge(page)).toBeFocused();
  }
  for (const key of ['Enter', 'Space']) {
    await page.keyboard.press(key);
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
  }
});

test('while the dialog is open the pointer stays and letter keys rest', async ({ page }) => {
  await open(page);
  await badge(page).click();
  await page.keyboard.press('m');
  await page.waitForTimeout(5000);
  await expect(page.locator('html')).not.toHaveClass(/idle/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: strings.soundHint })).toBeVisible();
});

test('the dialog fits a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page);
  await badge(page).click();
  const box = await dialog(page).boundingBox();
  expect(box?.x).toBeGreaterThanOrEqual(0);
  expect(box?.y).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(568);
  expect(await dialog(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  for (const target of await dialog(page).locator('a, button').all()) {
    expect((await target.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
});
