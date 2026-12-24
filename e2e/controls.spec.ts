import { expect, type Page, test } from '@playwright/test';
import { strings } from '../src/strings';
import type { FireState } from '../src/types';
import { findViolations, preferLowQuality } from './helpers';

const testBuild = 'http://localhost:4174/?seed=1';

type TestWindow = typeof window & { fireApp: { state: FireState; tier: string } };

const controls = (page: Page) => page.getByRole('group', { name: strings.controls });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const settingsPanel = (page: Page) =>
  page.getByRole('group', { name: strings.settings, exact: true });
const fire = (page: Page) =>
  page.evaluate(() => {
    const { state, tier } = (window as TestWindow).fireApp;
    return { ...state, tier };
  });

/** Records full screen and wake lock requests instead of touching the real screen. */
async function open(page: Page) {
  await preferLowQuality(page);
  await page.addInitScript(() => {
    let element: Element | null = null;
    const change = (value: Element | null) => {
      element = value;
      document.dispatchEvent(new Event('fullscreenchange'));
      return Promise.resolve();
    };
    const define = (target: object, name: string, get: () => unknown) =>
      Object.defineProperty(target, name, { configurable: true, get });
    define(document, 'fullscreenEnabled', () => true);
    define(document, 'fullscreenElement', () => element);
    Element.prototype.requestFullscreen = function () {
      return change(this);
    };
    document.exitFullscreen = () => change(null);

    const held = new Set<object>();
    Object.assign(window, { locks: held });
    define(navigator, 'wakeLock', () => ({
      request: async () => {
        const lock = {
          released: false,
          release: async () => {
            lock.released = true;
            held.delete(lock);
          },
        };
        held.add(lock);
        return lock;
      },
    }));
  });
  await page.goto(testBuild);
  await expect(controls(page)).toBeVisible();
}
const locks = (page: Page) =>
  page.evaluate(() => (window as unknown as { locks: Set<object> }).locks.size);

test('controls hide after 4 s without input and return', async ({ page }) => {
  await open(page);
  await page.mouse.move(50, 50);
  await page.waitForTimeout(3300);
  await expect(controls(page)).toBeVisible();
  await expect(controls(page)).toBeHidden({ timeout: 3000 });
  await expect(page.locator('html')).toHaveCSS('cursor', 'none');
  await page.mouse.move(60, 60);
  await expect(controls(page)).toBeVisible();

  // Not while a panel is open, nor while a control has keyboard focus.
  await button(page, strings.timer).click();
  await page.waitForTimeout(5000);
  await expect(controls(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('radio', { name: strings.timerOff })).toBeHidden();
  await button(page, strings.settings).focus();
  await page.keyboard.press('Shift');
  await page.waitForTimeout(5000);
  await expect(controls(page)).toBeVisible();
});

test('one evening by the fire', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);

  await button(page, strings.soundHint).click();
  await expect(button(page, strings.soundOff)).toBeVisible();
  await page.getByRole('slider', { name: strings.volume }).fill('25');

  await button(page, strings.fullscreen).click();
  await expect(button(page, strings.exitFullscreen)).toBeVisible();
  await button(page, strings.exitFullscreen).click();
  await expect(button(page, strings.fullscreen)).toBeVisible();

  await button(page, strings.settings).click();
  const panel = settingsPanel(page);
  await panel.getByRole('radio', { name: strings.qualityMedium }).check();
  await panel.getByRole('radio', { name: strings.motionReduced }).check();
  await panel.getByRole('checkbox', { name: strings.keepAwake }).check();
  expect((await fire(page)).tier).toBe('medium');
  await expect.poll(() => locks(page)).toBe(1);
  expect(await findViolations(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(button(page, strings.settings)).toBeFocused();

  await button(page, strings.timer).click();
  await page.getByRole('radio', { name: '30 minutes' }).check();
  await expect(page.locator('#announcer')).toHaveText('The fire will sleep in 30 minutes.');
  const { sleepAt } = await fire(page);
  expect((sleepAt ?? 0) - Date.now()).toBeGreaterThan(29 * 60_000);
  await page.keyboard.press('Escape');

  await page.reload();
  await expect(button(page, strings.soundHint)).toBeVisible();
  expect(await fire(page)).toMatchObject({ tier: 'medium', sleepAt: null });
  await button(page, strings.settings).click();
  await expect(panel.getByRole('radio', { name: strings.motionReduced })).toBeChecked();
  await expect(panel.getByRole('checkbox', { name: strings.keepAwake })).toBeChecked();
  await page.keyboard.press('Escape');
  await button(page, strings.soundHint).click();
  await expect(page.getByRole('slider', { name: strings.volume })).toHaveValue('25');
  expect(errors).toEqual([]);
});

test('letter keys work until they are switched off', async ({ page }) => {
  await open(page);
  await page.keyboard.press('m');
  await expect(button(page, strings.soundOff)).toBeVisible();
  await page.keyboard.press('m');
  await expect(button(page, strings.soundOn)).toBeVisible();
  await page.keyboard.press('f');
  await expect(button(page, strings.exitFullscreen)).toBeVisible();
  await page.keyboard.press('Control+f');
  await expect(button(page, strings.exitFullscreen)).toBeVisible();
  await page.keyboard.press('f');
  await expect(button(page, strings.fullscreen)).toBeVisible();

  await button(page, strings.settings).click();
  const shortcuts = settingsPanel(page).getByRole('checkbox', { name: strings.shortcuts });
  await shortcuts.press('m');
  await shortcuts.uncheck();
  await page.keyboard.press('Escape');
  await page.keyboard.press('m');
  await page.keyboard.press('f');
  await expect(button(page, strings.soundOn)).toBeVisible();
  await expect(button(page, strings.fullscreen)).toBeVisible();
});

test('the timer puts the fire to sleep in a hidden tab, and any choice wakes it', async ({
  page,
}) => {
  await page.clock.install();
  await open(page);
  await button(page, strings.settings).click();
  await settingsPanel(page).getByRole('checkbox', { name: strings.keepAwake }).check();
  await expect.poll(() => locks(page)).toBe(1);
  await button(page, strings.timer).click();
  await page.getByRole('radio', { name: '15 minutes' }).check();

  const setHidden = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { configurable: true, value });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await setHidden(true);
  await page.clock.fastForward(16 * 60_000);
  await setHidden(false);
  await expect.poll(async () => (await fire(page)).phase).toBe('asleep');
  // Once the fire sleeps, the screen may too.
  await expect.poll(() => locks(page)).toBe(0);

  // The same choice again starts a new quarter of an hour.
  await page.getByRole('radio', { name: '15 minutes' }).click();
  await expect.poll(async () => (await fire(page)).phase).toBe('burning');
  await expect.poll(() => locks(page)).toBe(1);
  await page.getByRole('radio', { name: strings.timerOff }).click();
  await expect(page.locator('#announcer')).toHaveText(strings.timerCleared);
  expect((await fire(page)).sleepAt).toBeNull();
});

test('beside the still picture, sound and full screen stay and 3D settings go', async ({
  page,
}) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await open(page);
  await expect(page.getByRole('img', { name: strings.stillLabel })).toBeVisible();
  await button(page, strings.soundHint).click();
  await expect(button(page, strings.soundOff)).toBeVisible();
  await expect(button(page, strings.fullscreen)).toBeVisible();
  await button(page, strings.settings).click();
  await expect(settingsPanel(page).getByRole('checkbox')).toHaveCount(2);
  await expect(settingsPanel(page).getByRole('radio')).toHaveCount(0);
});

test('fits a small phone, with targets of at least 44 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page);
  await button(page, strings.soundHint).click();
  const bar = await controls(page).boundingBox();
  expect(bar?.x).toBeGreaterThanOrEqual(0);
  expect((bar?.x ?? 0) + (bar?.width ?? 0)).toBeLessThanOrEqual(320);
  await button(page, strings.settings).click();
  for (const target of await controls(page).locator('button, label, a, #volume').all()) {
    if (!(await target.isVisible())) continue;
    const box = await target.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  const panel = await settingsPanel(page).boundingBox();
  expect(panel?.y).toBeGreaterThanOrEqual(0);
});

test('everything works by keyboard alone, with a visible focus ring', async ({
  page,
  browserName,
}) => {
  // Safari tabs to buttons and links only with Option held, unless its settings say otherwise.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await open(page);
  const focused = page.locator(':focus');
  const seen = new Set<string>();
  /** Tabs on until the control has focus; every stop on the way must show where it is. */
  const reach = async (name: string) => {
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press(tab);
      if ((await focused.count()) === 0) continue;
      const stop = await focused.evaluate((element) => {
        // A radio button or checkbox may show the ring on its label.
        const label = element.closest('label');
        const ringed = [element, ...(label ? [label] : [])].some((part) => {
          const { outlineStyle, outlineWidth } = getComputedStyle(part);
          return outlineStyle !== 'none' && Number.parseFloat(outlineWidth) >= 2;
        });
        return { name: element.ariaLabel ?? label?.textContent ?? element.textContent, ringed };
      });
      expect(stop.ringed, `focus ring on ${stop.name}`).toBe(true);
      seen.add(stop.name?.trim() ?? '');
      if (stop.name?.trim() === name) return;
    }
    throw new Error(`${name} cannot be reached; found ${[...seen].join(', ')}`);
  };

  await reach(strings.soundHint);
  await page.keyboard.press('Enter');
  await expect(button(page, strings.soundOff)).toBeVisible();
  await reach(strings.volume);
  const volume = page.getByRole('slider', { name: strings.volume });
  const before = Number(await volume.inputValue());
  await page.keyboard.press('ArrowLeft');
  expect(Number(await volume.inputValue())).toBeLessThan(before);

  await reach(strings.timer);
  await page.keyboard.press('Enter');
  await reach(strings.timerOff);
  await page.keyboard.press('ArrowDown');
  await expect.poll(async () => (await fire(page)).sleepAt).not.toBeNull();
  await page.keyboard.press('Escape');
  await expect(button(page, strings.timer)).toBeFocused();

  await reach(strings.settings);
  await page.keyboard.press('Enter');
  await reach(strings.keepAwake);
  await page.keyboard.press('Space');
  await expect.poll(() => locks(page)).toBe(1);
  await reach(strings.licences);
  await page.keyboard.press('Escape');
  await expect(button(page, strings.settings)).toBeFocused();

  await reach(strings.fullscreen);
  await page.keyboard.press('Enter');
  await expect(button(page, strings.exitFullscreen)).toBeFocused();
  await reach(`${strings.builtWith} ${strings.maker}`);
});
