import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { strings } from '../src/strings';

const testBuild = 'http://localhost:4174/?seed=1';

interface Stats {
  geometries: number;
  textures: number;
}
type TestWindow = typeof window & {
  fireApp: { stats(): Stats; dispose(): void };
  loseContext: WEBGL_lose_context;
  frameCount: number;
};

const animated = (page: Page) => page.getByRole('img', { name: strings.canvasLabel });
const still = (page: Page) => page.getByRole('img', { name: strings.stillLabel });
const stats = (page: Page) =>
  page.evaluate(() => {
    const { geometries, textures } = (window as TestWindow).fireApp.stats();
    return { geometries, textures };
  });
const frames = (page: Page) => page.evaluate(() => (window as TestWindow).frameCount);

/** Counts animation callbacks and opens the test build with a burning fire. */
async function open(page: Page) {
  await page.addInitScript(() => {
    const view = window as TestWindow;
    view.frameCount = 0;
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      request((now) => {
        view.frameCount++;
        callback(now);
      });
  });
  await page.goto(testBuild);
  await expect(page.locator('#fire.lit')).toBeVisible();
  await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#fire');
    const extension = canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('This browser cannot simulate a lost context');
    (window as TestWindow).loseContext = extension;
  });
}

async function expectBurning(page: Page) {
  await expect(animated(page)).toBeVisible();
  await expect(still(page)).toBeHidden();
  const before = await frames(page);
  await expect.poll(() => frames(page)).toBeGreaterThan(before + 3);
}

async function expectPaused(page: Page) {
  const before = await frames(page);
  await page.waitForTimeout(400);
  expect(await frames(page)).toBe(before);
}

test('without WebGL 2, shows the still fireplace and says why', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/');
  await expect(still(page)).toBeVisible();
  await expect(animated(page)).toBeHidden();
  await expect(page.locator('.message[role=status]')).toHaveText(strings.fallback);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('with a broken shader, shows the still fireplace', async ({ page }) => {
  await page.addInitScript(() => {
    const { shaderSource } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
      shaderSource.call(this, shader, `${source}\nbroken`);
    };
  });
  await page.goto('/');
  await expect(still(page)).toBeVisible();
  await expect(page.locator('.message[role=status]')).toHaveText(strings.fallback);
});

test('a lost context comes back, again and again, without piling up memory', async ({ page }) => {
  await open(page);
  await expectBurning(page);
  const before = await stats(page);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => (window as TestWindow).loseContext.loseContext());
    await expect(still(page)).toBeVisible();
    await expect(page.locator('.message[role=status]')).toBeHidden();
    await expectPaused(page);
    await page.evaluate(() => (window as TestWindow).loseContext.restoreContext());
    await expect(animated(page)).toBeVisible({ timeout: 2000 });
    await expectBurning(page);
    expect(await stats(page)).toEqual(before);
  }
});

test('a context lost for good offers a reload', async ({ page }) => {
  await page.clock.install();
  await open(page);
  await page.evaluate(() => (window as TestWindow).loseContext.loseContext());
  await expect(still(page)).toBeVisible();
  await page.clock.fastForward(9000);
  await expect(page.locator('.message[role=status]')).toBeHidden();
  await page.clock.fastForward(1100);
  await expect(page.locator('.message[role=status]')).toContainText(strings.lost);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.getByRole('button', { name: strings.reload }).click();
  await expect(animated(page)).toBeVisible();
  await expect(still(page)).toBeHidden();
});

test('draws nothing while hidden, or while kept by the browser for going back', async ({
  page,
}) => {
  await open(page);
  await expectBurning(page);
  const setHidden = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { configurable: true, value });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await setHidden(true);
  await expectPaused(page);
  await setHidden(false);
  await expectBurning(page);

  const move = (type: 'pagehide' | 'pageshow') =>
    page.evaluate(
      (name) => window.dispatchEvent(new PageTransitionEvent(name, { persisted: true })),
      type,
    );
  await move('pagehide');
  await expectPaused(page);
  await move('pageshow');
  await expectBurning(page);
});

test('closing the page frees everything', async ({ page }) => {
  await open(page);
  expect((await stats(page)).geometries).toBeGreaterThan(0);
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })),
  );
  await expectPaused(page);
  expect(await stats(page)).toEqual({ geometries: 0, textures: 0 });
});
