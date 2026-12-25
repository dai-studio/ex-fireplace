import './ui/controls.css';
import './ui/builtWith.css';
import { createApp } from './core/App';
import { readTestOptions } from './core/testOptions';
import { setUpBuiltWith } from './ui/builtWith';
import { createStillFireplace } from './ui/StillFireplace';

const canvas = document.querySelector<HTMLCanvasElement>('#fire');
const announcer = document.querySelector('#announcer');
const badge = document.querySelector<HTMLAnchorElement>('#built-with');
if (!canvas || !announcer || !badge) throw new Error('The page is incomplete');

setUpBuiltWith(badge);
const still = createStillFireplace(canvas);
const options = readTestOptions(window.location.search);
const announce = (text: string) => {
  announcer.textContent = text;
};

try {
  const app = createApp(canvas, still, announce, options);
  if (import.meta.env.MODE === 'test') Object.assign(window, { fireApp: app });
  await app.start();

  if (import.meta.env.DEV) {
    const { showTuningPanel } = await import('./dev/tuningPanel');
    showTuningPanel(app);
  }
  if (import.meta.env.MODE === 'test' && options.measure !== undefined) {
    const { measure } = await import('./dev/measure');
    measure(app, options.measure);
  }
} catch (error) {
  console.error(error);
  still.show('unsupported');
}
