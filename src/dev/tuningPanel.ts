import type { App } from '../core/App';

/** Development only: sliders for judging the flame and a quick way to see it fall asleep. Never part of a build. */
export function showTuningPanel(app: App): void {
  const flame = app.view?.flame;
  if (!flame) return;
  const panel = document.createElement('details');
  panel.open = true;
  panel.style.cssText =
    'position:fixed;top:12px;left:12px;padding:10px 14px;border-radius:10px;background:#241619e6;font:13px/1.6 system-ui;width:230px';
  panel.innerHTML = '<summary>Tuning (development only)</summary>';

  const values: Record<string, number | string> = {};
  const slider = (
    label: string,
    [min, max]: [number, number],
    start: number,
    apply: (value: number) => void,
  ) => {
    const row = document.createElement('label');
    row.style.display = 'block';
    const text = document.createElement('span');
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min, max, step: 0.01, value: start });
    input.style.width = '100%';
    const show = (value: number) => {
      values[label] = value;
      text.textContent = `${label}: ${value.toFixed(2)}`;
    };
    input.addEventListener('input', () => {
      show(input.valueAsNumber);
      apply(input.valueAsNumber);
    });
    show(start);
    row.append(text, input);
    panel.append(row);
  };

  slider('height', [0.5, 1.6], flame.height, (v) => {
    flame.height = v;
  });
  slider('width', [0.5, 1.8], flame.width, (v) => {
    flame.width = v;
  });
  slider('sway', [0, 1], flame.sway, (v) => {
    flame.sway = v;
  });
  slider('speed', [0.2, 2.5], flame.speed, (v) => {
    flame.speed = v;
  });
  (['core', 'inner', 'middle'] as const).forEach((name, i) => {
    slider(`${name} band`, [0, 1.4], flame.bands[i] ?? 0, (v) => {
      flame.bands[i] = v;
    });
  });

  const hold = document.createElement('input');
  hold.type = 'checkbox';
  let intensity = 1;
  const applyHold = () => app.holdIntensity(hold.checked ? intensity : null);
  slider('intensity', [0.05, 1], intensity, (v) => {
    intensity = v;
    hold.checked = true;
    applyHold();
  });
  hold.addEventListener('change', applyHold);
  const holdLabel = document.createElement('label');
  holdLabel.append(hold, ' Hold this intensity');

  const copy = document.createElement('button');
  copy.textContent = 'Copy values';
  copy.style.cssText = 'display:block;margin-top:8px';
  copy.addEventListener('click', () =>
    navigator.clipboard.writeText(JSON.stringify(values, null, 2)),
  );
  const sleep = document.createElement('button');
  sleep.textContent = 'Fall asleep in 70 s';
  let sleeping = false;
  sleep.addEventListener('click', () => {
    sleeping = !sleeping;
    app.setSleepAt(sleeping ? Date.now() + 70_000 : null);
    sleep.textContent = sleeping ? 'Wake' : 'Fall asleep in 70 s';
  });

  panel.append(holdLabel, sleep, copy);
  document.body.append(panel);
}
