import { expect, type Page, test } from '@playwright/test';
import { createFireSimulation } from '../../src/core/FireSimulation';

// T-7, the part about flashes: WCAG 2.3.1, measured on every frame of 60 s.
// The window is half of the 1024x768 that WCAG assumes, so its 341x256 area is 170x128 here.
const WIDTH = 512;
const HEIGHT = 384;
const CELL = 8;
const COLUMNS = WIDTH / CELL;
const ROWS = HEIGHT / CELL;
const AREA = { columns: 21, rows: 16 };
/** A quarter of that area. Smaller flashes are safe. */
const LIMIT = (AREA.columns * AREA.rows) / 4;
const FPS = 30;
const FRAMES = 60 * FPS;
const CHUNK = 150;

type Drive = { state: { phase: string; intensity: number; sleepAt: null }; dt: number };
type TestWindow = typeof window & {
  fireApp: {
    view: {
      setPlace(place: string): void;
      update(state: Drive['state'], dt: number): void;
      render(): void;
    };
  };
};

/** Draws the frames one by one and returns the average colour of every cell. */
async function film(page: Page, intensities: number[]): Promise<Uint8Array[]> {
  const frames: Uint8Array[] = [];
  for (let start = 0; start < intensities.length; start += CHUNK) {
    const data = await page.evaluate(
      ({ levels, dt, columns, rows }) => {
        const { view } = (window as TestWindow).fireApp;
        const fire = document.querySelector<HTMLCanvasElement>('#fire');
        const small = new OffscreenCanvas(columns, rows);
        const context = small.getContext('2d', { willReadFrequently: true });
        if (!fire || !context) throw new Error('Nothing to film');
        context.imageSmoothingQuality = 'high';
        const out: number[][] = [];
        for (const intensity of levels) {
          view.update({ phase: 'burning', intensity, sleepAt: null }, dt);
          view.render();
          context.drawImage(fire, 0, 0, columns, rows);
          out.push(Array.from(context.getImageData(0, 0, columns, rows).data));
        }
        return out;
      },
      {
        levels: intensities.slice(start, start + CHUNK),
        dt: 1 / FPS,
        columns: COLUMNS,
        rows: ROWS,
      },
    );
    for (const frame of data) frames.push(Uint8Array.from(frame));
  }
  return frames;
}

const linear = Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

/** Frames at which a value turned by at least `step`, each time in the opposite direction. */
function turns(values: number[], step: number, counts: (low: number) => boolean): number[] {
  const found: number[] = [];
  let low = values[0] ?? 0;
  let high = low;
  let direction = 0;
  values.forEach((value, frame) => {
    low = Math.min(low, value);
    high = Math.max(high, value);
    if (direction <= 0 && value - low >= step && counts(low)) {
      found.push(frame);
      direction = 1;
      high = value;
    } else if (direction >= 0 && high - value >= step && counts(value)) {
      found.push(frame);
      direction = -1;
      low = value;
    }
  });
  return found;
}

/** Largest part of any 10 degree area that flashes more than `flashes` times within a second. */
function worstArea(cells: number[][], flashes: number): number {
  let worst = 0;
  for (let frame = 0; frame < FRAMES; frame++) {
    const busy = cells.map((frames) => {
      let count = 0;
      for (const f of frames) if (f > frame - FPS && f <= frame) count++;
      // A flash is a pair of opposite changes.
      return count > flashes * 2 ? 1 : 0;
    });
    if (!busy.includes(1)) continue;
    for (let top = 0; top + AREA.rows <= ROWS; top++) {
      for (let left = 0; left + AREA.columns <= COLUMNS; left++) {
        let sum = 0;
        for (let y = top; y < top + AREA.rows; y++) {
          for (let x = left; x < left + AREA.columns; x++) sum += busy[y * COLUMNS + x] ?? 0;
        }
        worst = Math.max(worst, sum);
      }
    }
  }
  return worst;
}

function analyse(frames: Uint8Array[]) {
  const general: number[][] = [];
  const red: number[][] = [];
  for (let cell = 0; cell < COLUMNS * ROWS; cell++) {
    const luminance: number[] = [];
    const redness: number[] = [];
    for (const frame of frames) {
      const [r = 0, g = 0, b = 0] = [0, 1, 2].map((i) => linear[frame[cell * 4 + i] ?? 0]);
      luminance.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
      // Only saturated red counts for a red flash.
      redness.push(r / (r + g + b || 1) >= 0.8 ? Math.max(0, r - g - b) * 320 : 0);
    }
    general.push(turns(luminance, 0.1, (low) => low < 0.8));
    red.push(turns(redness, 20, () => true));
  }
  return { general, red };
}

test('the way flashes are counted finds a real flash', () => {
  const steady = Array.from({ length: FRAMES }, (_, i) => 0.3 + 0.04 * Math.sin(i));
  expect(turns(steady, 0.1, () => true)).toEqual([]);
  // Five flashes a second.
  const strobe = Array.from({ length: FRAMES }, (_, i) => (i % 6 < 3 ? 0.1 : 0.5));
  expect(turns(strobe, 0.1, () => true).length).toBeGreaterThan(9 * 60);
  expect(worstArea(Array(COLUMNS * ROWS).fill(turns(strobe, 0.1, () => true)), 3)).toBe(
    AREA.columns * AREA.rows,
  );
});

const full = Array<number>(FRAMES).fill(1);
const falling = () => {
  const simulation = createFireSimulation(1);
  simulation.setSleepAt(60_000);
  return full.map((_, i) => {
    simulation.update((i * 1000) / FPS, 1 / FPS);
    return simulation.state.intensity;
  });
};

for (const [name, place, intensities] of [
  ['a full fire', 'fireplace', full],
  ['a fire that falls asleep', 'fireplace', falling()],
  ['a full fire in the stove', 'stove', full],
] as const) {
  test(`${name} never flashes more than three times a second`, async ({ page }) => {
    await page.setViewportSize({ width: WIDTH, height: HEIGHT });
    await page.goto('http://localhost:4174/?seed=1&freeze=1&intensity=1');
    await expect(page.locator('#fire.lit')).toBeVisible();
    await page.evaluate((to) => (window as TestWindow).fireApp.view.setPlace(to), place);

    const frames = await film(page, [...intensities]);
    // The film shows a moving fire.
    expect(frames[10]).not.toEqual(frames[40]);
    const { general, red } = analyse(frames);
    const result = { general: worstArea(general, 3), red: worstArea(red, 3) };
    console.log(
      `${name}: at most ${result.general} of ${LIMIT} cells flash, ${result.red} in saturated red`,
    );
    expect(result.general).toBeLessThan(LIMIT);
    expect(result.red).toBeLessThan(LIMIT);
  });
}
