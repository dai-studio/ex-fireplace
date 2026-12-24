import { createSoundscape } from '../audio/Soundscape';
import { createFireView, type FireView, tiers } from '../scene/FireView';
import type { StageStats } from '../scene/Stage';
import { strings } from '../strings';
import type { FireState } from '../types';
import { type ControlBar, createControlBar } from '../ui/ControlBar';
import type { StillFireplace } from '../ui/StillFireplace';
import { listenForWord } from '../ui/secretWord';
import { createFireSimulation } from './FireSimulation';
import { createFrameLimiter } from './frameLimiter';
import { createQualityGovernor, type Tier } from './QualityGovernor';
import { createSettingsStore } from './SettingsStore';
import type { TestOptions } from './testOptions';
import { createWakeLock } from './wakeLock';

/** Longest animation step, so a stall never makes the fire leap. */
const MAX_STEP = 0.1;
/** How long to wait for a lost graphics context before offering a reload. */
const CONTEXT_WAIT_MS = 10_000;
/** The picture fades out, and in again, within this time each, as in index.html. */
const FADE_MS = 400;
/** For a friend who loves wood-burning stoves. */
const STOVE_WORD = 'alan';
/** Test pictures are stepped at this rate. */
const FREEZE_FPS = 60;

export interface App {
  /** Always ends with something to look at: the fire, or the still picture if 3D fails. */
  start(): Promise<void>;
  dispose(): void;
  /** the 3D picture, unless this device cannot show it */
  readonly view: FireView | undefined;
  readonly state: Readonly<FireState>;
  readonly tier: Tier;
  /** epoch milliseconds; null cancels the timer and wakes the fire */
  setSleepAt(ms: number | null): void;
  /** for tuning and tests */
  holdIntensity(value: number | null): void;
  /** for measuring: calls back after each drawn frame, with its time; returns a stop function */
  onDraw(fn: (now: number) => void): () => void;
  /** last known graphics numbers, also after closing */
  stats(): StageStats | undefined;
}

export function createApp(
  canvas: HTMLCanvasElement,
  still: StillFireplace,
  announce: (text: string) => void,
  options: TestOptions = {},
): App {
  const container = canvas.parentElement;
  if (!container) throw new Error('The canvas needs a container');

  const seed = options.seed ?? Math.floor(Math.random() * 65_536);
  const settings = createSettingsStore();
  const simulation = createFireSimulation(seed);
  const sound = createSoundscape(seed);
  sound.setVolume(settings.get().volume);
  const wakeLock = createWakeLock();
  const precise = window.matchMedia('(pointer: fine)').matches;
  const quality = createQualityGovernor(precise ? 'high' : 'medium');
  quality.setQuality(settings.get().quality);
  const systemMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let view: FireView | undefined;
  let stats: FireView['stats'] | undefined;
  let bar: ControlBar | undefined;
  const events = new AbortController();
  const { signal } = events;

  const held: FireState = { phase: 'burning', intensity: 1, sleepAt: null };
  let holding = false;
  let lastCallback: number | null = null;
  let lastDrawn: number | null = null;
  let request = 0;
  let started = false;
  let disposed = false;
  let lost = false;
  /** the page was left, but the browser may bring it back */
  let away = false;
  let contextTimer: ReturnType<typeof setTimeout> | undefined;
  let unseenTimer: ReturnType<typeof setInterval> | undefined;
  let fadeTimer: ReturnType<typeof setTimeout> | undefined;
  let watchDraw: ((now: number) => void) | undefined;
  let shouldDraw = createFrameLimiter(tiers[quality.tier].fps);

  const updateWakeLock = () => {
    wakeLock.setWanted(settings.get().keepAwake && simulation.state.phase !== 'asleep');
  };

  /** Moves the fire on, seen or not. */
  const burn = (nowMs: number, dt: number) => {
    const { phase } = simulation.state;
    simulation.update(nowMs, dt);
    if (simulation.state.phase !== phase) updateWakeLock();
    const state = holding ? held : simulation.state;
    sound.setIntensity(state.intensity);
    return state;
  };

  const frame = (now: number) => {
    request = requestAnimationFrame(frame);
    if (lastCallback !== null) quality.sample(now - lastCallback);
    lastCallback = now;
    if (!shouldDraw(now)) return;
    const dt = lastDrawn === null ? 0 : Math.min((now - lastDrawn) / 1000, MAX_STEP);
    lastDrawn = now;
    view?.update(burn(Date.now(), dt), dt);
    draw();
    watchDraw?.(now);
  };

  const draw = () => {
    try {
      view?.render();
    } catch (error) {
      // A shader failed after the start, for example at a new quality level.
      giveUpView(error);
      updateRunning();
    }
  };

  /** Without 3D, the still picture takes over; sound and controls carry on. */
  const giveUpView = (error: unknown) => {
    console.error(error);
    view?.dispose();
    view = undefined;
    clearTimeout(contextTimer);
    still.show('unsupported');
    bar?.setStill(true);
  };

  /** Draws only while there is someone to see it and something to draw with. */
  const updateRunning = () => {
    cancelAnimationFrame(request);
    clearInterval(unseenTimer);
    if (!started || disposed || away) return;

    if (view && !lost && !document.hidden) {
      if (options.freeze !== undefined) {
        draw();
        return;
      }
      // Start from a step of zero: the fire continues where it was and eases to its new level.
      lastCallback = null;
      lastDrawn = null;
      request = requestAnimationFrame(frame);
    } else if (sound.enabled || !document.hidden) {
      // Nothing is drawn, but the sound and the sleep timer still follow the fire.
      let last = Date.now();
      unseenTimer = setInterval(() => {
        const now = Date.now();
        burn(now, Math.max(0, now - last) / 1000);
        last = now;
      }, 1000);
    }
  };

  const onContextLost = (event: Event) => {
    event.preventDefault();
    if (!view) return;
    lost = true;
    updateRunning();
    still.show();
    bar?.setStill(true);
    clearTimeout(contextTimer);
    contextTimer = setTimeout(() => still.show('lost'), CONTEXT_WAIT_MS);
  };
  // three.js rebuilds its own state first, and uploads the scene again on the next render.
  // A restoration after the wait is welcome too: phones restore when the page is opened again.
  const onContextRestored = () => {
    clearTimeout(contextTimer);
    lost = false;
    if (!started || !view) return;
    still.hide();
    bar?.setStill(false);
    refit();
    updateRunning();
  };

  const onPageHide = (event: PageTransitionEvent) => {
    settings.flush();
    if (event.persisted) {
      away = true;
      updateRunning();
    } else {
      dispose();
    }
  };
  const onPageShow = () => {
    away = false;
    updateRunning();
  };

  // Resizing clears the canvas, so draw again at once instead of showing a blank frame.
  const refit = () => {
    view?.fit();
    if (started && !lost) draw();
  };
  const resizes = new ResizeObserver(refit);

  const configureView = () => {
    const { motion } = settings.get();
    const reduced = motion === 'system' ? systemMotion.matches : motion === 'reduced';
    shouldDraw = createFrameLimiter(tiers[quality.tier].fps);
    view?.configure(quality.tier, reduced);
    if (started && !lost) draw();
  };
  quality.onChange(configureView);

  let applied = settings.get();
  settings.subscribe((next) => {
    const previous = applied;
    applied = next;
    sound.setVolume(next.volume);
    if (next.quality !== previous.quality) quality.setQuality(next.quality);
    if (next.motion !== previous.motion) configureView();
    updateWakeLock();
  });

  const setSleepAt = (ms: number | null) => {
    simulation.setSleepAt(ms);
    sound.setSleepAt(ms);
  };

  const toggleSound = async () => {
    if (sound.enabled) {
      sound.disable();
      bar?.setSound('off');
    } else {
      const pending = sound.enable();
      bar?.setSound('on');
      if (!(await pending)) {
        bar?.setSound('unavailable');
        announce(strings.soundUnavailable);
      }
    }
    updateRunning();
  };

  /** Moves the fire from the fireplace to the wood stove, or back, while the picture is dark. */
  const togglePlace = () => {
    if (!view || lost || fadeTimer !== undefined) return;
    canvas.classList.remove('lit');
    fadeTimer = setTimeout(() => {
      if (view) {
        view.setPlace(view.place === 'stove' ? 'fireplace' : 'stove');
        const label = view.place === 'stove' ? strings.stoveLabel : strings.canvasLabel;
        canvas.ariaLabel = label;
        announce(label);
        if (!lost) draw();
      }
      canvas.classList.add('lit');
      // Ready for the next change once the picture is back.
      fadeTimer = setTimeout(() => {
        fadeTimer = undefined;
      }, FADE_MS);
    }, FADE_MS);
  };

  const startView = async () => {
    try {
      view = createFireView(canvas, container, seed);
      stats = view.stats;
      configureView();
      await view.warmUp();
      if (disposed) return;
      if (options.freeze === undefined) {
        view.update(burn(Date.now(), 0), 0);
      } else {
        const dt = 1 / FREEZE_FPS;
        const steps = Math.round(options.freeze * FREEZE_FPS);
        for (let i = 1; i <= steps; i++) view.update(burn(i * dt * 1000, dt), dt);
      }
      view.render();
      if (!lost) still.hide();
      canvas.classList.add('lit');
      resizes.observe(container);
    } catch (error) {
      giveUpView(error);
    }
  };

  const holdIntensity = (value: number | null) => {
    holding = value !== null;
    if (value !== null) held.intensity = value;
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    updateRunning();
    events.abort();
    clearTimeout(contextTimer);
    clearTimeout(fadeTimer);
    resizes.disconnect();
    settings.flush();
    bar?.dispose();
    wakeLock.dispose();
    sound.dispose();
    view?.dispose();
  };

  return {
    dispose,
    holdIntensity,
    setSleepAt,
    stats: () => stats?.(),
    get view() {
      return view;
    },
    get state() {
      return simulation.state;
    },
    get tier() {
      return quality.tier;
    },
    onDraw(fn) {
      watchDraw = fn;
      return () => {
        watchDraw = undefined;
      };
    },

    async start() {
      if (options.intensity !== undefined) holdIntensity(options.intensity);
      systemMotion.addEventListener('change', configureView, { signal });
      canvas.addEventListener('webglcontextlost', onContextLost, { signal });
      canvas.addEventListener('webglcontextrestored', onContextRestored, { signal });
      document.addEventListener('visibilitychange', updateRunning, { signal });
      window.addEventListener('pagehide', onPageHide, { signal });
      window.addEventListener('pageshow', onPageShow, { signal });

      await startView();
      if (disposed) return;
      started = true;
      updateRunning();
      updateWakeLock();
      listenForWord(STOVE_WORD, togglePlace, signal);

      // Test pictures show the fire alone.
      if (options.freeze !== undefined) return;
      bar = createControlBar(settings.get(), {
        toggleSound,
        setTimer(minutes) {
          setSleepAt(minutes === 0 ? null : Date.now() + minutes * 60_000);
          announce(
            minutes === 0
              ? strings.timerCleared
              : strings.timerSet.replace('{minutes}', String(minutes)),
          );
        },
        toggleFullscreen() {
          const change = document.fullscreenElement
            ? document.exitFullscreen()
            : document.documentElement.requestFullscreen();
          change.catch(() => {});
        },
        changeSettings: settings.set,
      });
      bar.setStill(!view || lost);
    },
  };
}
