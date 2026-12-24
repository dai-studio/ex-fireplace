import { wakeLockSupported } from '../core/wakeLock';
import { strings } from '../strings';
import type { Settings } from '../types';
import { icons } from './icons';
import { watchIdle } from './idle';

const HIDE_AFTER_MS = 4000;

export type TimerMinutes = 0 | 15 | 30 | 60;
const timerChoices: TimerMinutes[] = [0, 15, 30, 60];

export interface ControlBarActions {
  toggleSound(): Promise<void>;
  setTimer(minutes: TimerMinutes): void;
  toggleFullscreen(): void;
  changeSettings(patch: Partial<Omit<Settings, 'version'>>): void;
}

export interface ControlBar {
  setSound(state: 'off' | 'on' | 'unavailable'): void;
  /** hides the settings that only matter to the 3D picture */
  setStill(still: boolean): void;
  dispose(): void;
}

function create<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  properties: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

function createButton(id: string, icon: string, label: string): HTMLButtonElement {
  const button = create('button', { type: 'button', id, innerHTML: icon });
  button.ariaLabel = label;
  button.title = label;
  return button;
}

/** A labelled group of radio buttons. Choosing the current one again counts too. */
function createChoice<T extends string | number>(
  name: string,
  label: string,
  choices: (readonly [value: T, label: string])[],
  current: T,
  choose: (value: T) => void,
): HTMLFieldSetElement {
  const group = create('fieldset', {}, create('legend', {}, label));
  for (const [value, text] of choices) {
    const input = create('input', { type: 'radio', name, checked: value === current });
    input.value = String(value);
    // Keyboard selection sends a click as well.
    input.addEventListener('click', () => choose(value));
    group.append(create('label', {}, input, text));
  }
  return group;
}

function createSwitch(
  label: string,
  checked: boolean,
  change: (value: boolean) => void,
): HTMLLabelElement {
  const input = create('input', { type: 'checkbox', checked });
  input.addEventListener('change', () => change(input.checked));
  return create('label', {}, input, label);
}

/** The browser opens and closes it, also on Escape or a click elsewhere. */
function createPanel(button: HTMLButtonElement, label: string, ...content: Node[]): HTMLElement {
  const panel = create('div', { className: 'panel', popover: 'auto' }, ...content);
  panel.role = 'group';
  panel.ariaLabel = label;
  button.popoverTargetElement = panel;
  // Safari does not focus what is clicked, so there the browser finds no focus to return.
  panel.addEventListener('toggle', () => {
    if (!panel.matches(':popover-open') && document.activeElement === document.body) button.focus();
  });
  return panel;
}

export function createControlBar(
  initial: Readonly<Settings>,
  actions: ControlBarActions,
): ControlBar {
  const events = new AbortController();
  const { signal } = events;

  const sound = createButton('sound', icons.soundOff, '');
  const soundText = create('span');
  sound.append(soundText);
  sound.addEventListener('click', () => void actions.toggleSound());

  const volume = create('input', { type: 'range', id: 'volume', min: '0', max: '100' });
  volume.valueAsNumber = Math.round(initial.volume * 100);
  volume.ariaLabel = strings.volume;
  const describeVolume = () => {
    volume.ariaValueText = `${volume.value}%`;
  };
  describeVolume();
  volume.addEventListener('input', () => {
    describeVolume();
    actions.changeSettings({ volume: volume.valueAsNumber / 100 });
  });

  const timer = createButton('timer', icons.timer, strings.timer);
  const timerPanel = createPanel(
    timer,
    strings.timer,
    createChoice(
      'timer',
      strings.timer,
      timerChoices.map((minutes) => [
        minutes,
        minutes === 0
          ? strings.timerOff
          : strings.timerMinutes.replace('{minutes}', String(minutes)),
      ]),
      0,
      (minutes) => {
        timer.classList.toggle('active', minutes !== 0);
        actions.setTimer(minutes);
      },
    ),
  );

  let shortcuts = initial.shortcuts;
  const settings = createButton('settings', icons.settings, strings.settings);
  const viewChoices = [
    createChoice(
      'quality',
      strings.quality,
      [
        ['auto', strings.qualityAuto],
        ['low', strings.qualityLow],
        ['medium', strings.qualityMedium],
        ['high', strings.qualityHigh],
      ] as const satisfies [Settings['quality'], string][],
      initial.quality,
      (quality) => actions.changeSettings({ quality }),
    ),
    createChoice(
      'motion',
      strings.motion,
      [
        ['system', strings.motionSystem],
        ['full', strings.motionFull],
        ['reduced', strings.motionReduced],
      ] as const satisfies [Settings['motion'], string][],
      initial.motion,
      (motion) => actions.changeSettings({ motion }),
    ),
  ];
  const switches = [
    createSwitch(strings.shortcuts, initial.shortcuts, (value) => {
      shortcuts = value;
      actions.changeSettings({ shortcuts: value });
    }),
  ];
  if (wakeLockSupported()) {
    switches.unshift(
      createSwitch(strings.keepAwake, initial.keepAwake, (keepAwake) =>
        actions.changeSettings({ keepAwake }),
      ),
    );
  }
  // Only the build writes this file (vite.config.ts), so the link does not work in development.
  const licences = create(
    'a',
    { href: '/licenses.txt', target: '_blank', rel: 'license noopener' },
    strings.licences,
  );
  const settingsPanel = createPanel(
    settings,
    strings.settings,
    ...viewChoices,
    ...switches,
    licences,
  );

  const bar = create(
    'div',
    { id: 'controls' },
    sound,
    volume,
    timer,
    timerPanel,
    settings,
    settingsPanel,
  );
  bar.role = 'group';
  bar.ariaLabel = strings.controls;

  if (document.fullscreenEnabled) {
    const fullscreen = createButton('fullscreen', icons.fullscreen, strings.fullscreen);
    fullscreen.addEventListener('click', actions.toggleFullscreen);
    document.addEventListener(
      'fullscreenchange',
      () => {
        const active = document.fullscreenElement !== null;
        const label = active ? strings.exitFullscreen : strings.fullscreen;
        fullscreen.innerHTML = active ? icons.exitFullscreen : icons.fullscreen;
        fullscreen.ariaLabel = label;
        fullscreen.title = label;
      },
      { signal },
    );
    bar.append(fullscreen);
  }

  window.addEventListener(
    'keydown',
    (event) => {
      if (!shortcuts || event.repeat || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.target instanceof HTMLInputElement) return;
      const key = event.key.toLowerCase();
      if (key === 'm') void actions.toggleSound();
      if (key === 'f' && document.fullscreenEnabled) actions.toggleFullscreen();
    },
    { signal },
  );

  const setSound = (state: 'off' | 'on' | 'unavailable', hint = false) => {
    const label = {
      off: hint ? strings.soundHint : strings.soundOn,
      on: strings.soundOff,
      unavailable: strings.soundUnavailable,
    }[state];
    const showText = hint || state === 'unavailable';
    sound.querySelector('svg')?.remove();
    sound.insertAdjacentHTML('afterbegin', state === 'on' ? icons.soundOn : icons.soundOff);
    soundText.textContent = showText ? label : '';
    sound.ariaLabel = label;
    sound.title = label;
    volume.hidden = state !== 'on';
  };
  setSound('off', true);

  document.querySelector('main')?.append(bar);

  const stopWatching = watchIdle(
    HIDE_AFTER_MS,
    () => bar.querySelector(':popover-open, :focus-visible') !== null,
    (idle) => document.documentElement.classList.toggle('idle', idle),
  );

  return {
    setSound,

    setStill(still) {
      for (const choice of viewChoices) choice.hidden = still;
    },

    dispose() {
      stopWatching();
      events.abort();
      document.documentElement.classList.remove('idle');
      bar.remove();
    },
  };
}
