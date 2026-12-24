import { expect, type Page, test } from '@playwright/test';
import { strings } from '../src/strings';
import { preferLowQuality } from './helpers';

type TestWindow = typeof window & {
  fireApp: {
    setSleepAt(ms: number | null): void;
  };
  /** highest output level since the last call */
  takePeak(): number;
};

/** Opens the test build with a meter in place of the speakers, so tests are silent. */
async function open(page: Page) {
  await preferLowQuality(page);
  await page.addInitScript(() => {
    const appTimers: number[] = [];
    const startTimer = window.setInterval;
    window.setInterval = ((run: TimerHandler, ms?: number) => {
      const id = startTimer(run, ms);
      appTimers.push(id);
      return id;
    }) as typeof window.setInterval;
    Object.assign(window, { appTimers });

    let peak = 0;
    const connect = AudioNode.prototype.connect as (target: AudioNode) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, target: AudioNode) {
      if (!(target instanceof AudioDestinationNode)) return connect.call(this, target);
      // Longer than the 100 ms between readings, shorter than the wait before audio is suspended.
      const meter = new AnalyserNode(this.context, { fftSize: 8192 });
      const mute = new GainNode(this.context, { gain: 0 });
      connect.call(this, meter);
      connect.call(meter, mute);
      connect.call(mute, target);
      const samples = new Float32Array(meter.fftSize);
      startTimer(() => {
        meter.getFloatTimeDomainData(samples);
        for (const s of samples) peak = Math.max(peak, Math.abs(s));
      }, 100);
      return target;
    } as typeof AudioNode.prototype.connect;
    (window as TestWindow).takePeak = () => {
      const value = peak;
      peak = 0;
      return value;
    };
  });
  await page.goto('http://localhost:4174/?seed=1');
  await expect(page.locator('#fire.lit')).toBeVisible();
}

const soundButton = (page: Page) => page.locator('#sound');

async function setSound(page: Page, on: boolean) {
  await page.mouse.move(100, on ? 100 : 120);
  await soundButton(page).click();
  await expect(soundButton(page)).toHaveAccessibleName(on ? strings.soundOff : strings.soundOn);
}

/** Loudest moment over the next seconds; the first reading clears what came before. */
async function listen(page: Page, seconds: number) {
  await page.waitForTimeout(800);
  await page.evaluate(() => (window as TestWindow).takePeak());
  await page.waitForTimeout(seconds * 1000);
  return page.evaluate(() => (window as TestWindow).takePeak());
}

/** Crackles are far louder than the roar and hiss, so this level proves crackles. */
const CRACKLE = 0.015;

/** Crackles are random and mostly quiet, so wait for a clear one. Returns its level. */
async function hearCrackle(page: Page) {
  await listen(page, 0);
  let peak = 0;
  await expect
    .poll(
      async () => {
        peak = Math.max(peak, await page.evaluate(() => (window as TestWindow).takePeak()));
        return peak;
      },
      { timeout: 12_000 },
    )
    .toBeGreaterThan(CRACKLE);
  return peak;
}

test('sound starts when asked, keeps going while hidden, and stops', async ({ page }) => {
  await open(page);
  expect(await listen(page, 0.3)).toBe(0);
  await setSound(page, true);
  await page.waitForTimeout(1500);
  expect(await hearCrackle(page)).toBeLessThanOrEqual(0.708 * 0.36);

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  // Longer than crackles are planned ahead.
  await page.waitForTimeout(3500);
  await hearCrackle(page);

  await setSound(page, false);
  await page.waitForTimeout(1700);
  expect(await listen(page, 0.5)).toBeLessThan(1e-4);
});

test('crackles go on in a hidden tab whose timers barely run', async ({ page }) => {
  await open(page);
  await setSound(page, true);
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    // As if the browser held back every timer of the app. The meter reads by its own.
    for (const id of (window as unknown as { appTimers: number[] }).appTimers) clearInterval(id);
  });
  await page.waitForTimeout(6000);
  await hearCrackle(page);
});

test('sound reaches silence at the sleep time and comes back', async ({ page }) => {
  await open(page);
  await setSound(page, true);
  await page.waitForTimeout(1500);
  await page.evaluate(() => (window as TestWindow).fireApp.setSleepAt(Date.now() + 2000));
  await page.waitForTimeout(1700);
  expect(await listen(page, 1.5)).toBeLessThan(1e-4);
  await page.evaluate(() => (window as TestWindow).fireApp.setSleepAt(null));
  await page.waitForTimeout(3000);
  await hearCrackle(page);
});

for (const [name, breakAudio] of [
  [
    'cannot be created',
    () => {
      window.AudioContext = class {
        constructor() {
          throw new Error('No audio device');
        }
      } as unknown as typeof AudioContext;
    },
  ],
  [
    'never starts',
    () => {
      AudioContext.prototype.resume = () => new Promise(() => {});
      Object.defineProperty(BaseAudioContext.prototype, 'state', { get: () => 'suspended' });
    },
  ],
] as const) {
  test(`when audio ${name}, the fire burns on without errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page);
    await page.evaluate(breakAudio);
    await soundButton(page).click();
    await expect(soundButton(page)).toHaveText(strings.soundUnavailable, { timeout: 4000 });
    await expect(page.locator('#announcer')).toHaveText(strings.soundUnavailable);
    const canvas = page.locator('#fire');
    const style = '#controls { display: none !important }';
    const first = await canvas.screenshot({ style });
    await page.waitForTimeout(300);
    expect((await canvas.screenshot({ style })).equals(first)).toBe(false);
    expect(errors).toEqual([]);
  });
}
