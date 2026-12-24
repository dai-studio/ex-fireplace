import { expect, type Page, test } from '@playwright/test';
import { strings } from '../src/strings';
import { findViolations, preferLowQuality } from './helpers';

const place = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { fireApp: { view: { place: string } } }).fireApp.view.place,
  );
const lit = (page: Page) => expect(page.locator('#fire.lit')).toHaveCSS('opacity', '1');

test.beforeEach(async ({ page }) => {
  await preferLowQuality(page);
  await page.goto('http://localhost:4174/');
  await expect(page.getByRole('group', { name: strings.controls })).toBeVisible();
  await lit(page);
});

test('typing "alan" moves the fire to a wood stove, and back', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.keyboard.type('alan');
  await expect.poll(() => place(page)).toBe('stove');
  await expect(page.getByRole('img', { name: strings.stoveLabel })).toBeVisible();
  await expect(page.locator('#announcer')).toHaveText(strings.stoveLabel);
  await lit(page);
  expect(await findViolations(page)).toEqual([]);

  // The change back waits until the picture has returned.
  await page.waitForTimeout(500);
  await page.keyboard.press('Shift');
  await page.keyboard.type('Alan');
  await expect.poll(() => place(page)).toBe('fireplace');
  await expect(page.getByRole('img', { name: strings.canvasLabel })).toBeVisible();
  await lit(page);
  expect(errors).toEqual([]);
});

test('other words and browser shortcuts leave the fireplace alone', async ({ page }) => {
  await page.keyboard.type('alarn');
  await page.keyboard.type('ala');
  await page.keyboard.press('Control+n');
  await page.waitForTimeout(600);
  expect(await place(page)).toBe('fireplace');
});
