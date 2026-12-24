import { createEnvelope, type Envelope } from './envelope';
import { createFireSound, type FireSound } from './fireSound';

const FADE_SECONDS = 2;
const SLEEP_FADE_SECONDS = 60;
const TICK_MS = 1000;
/** Crackles are planned this far ahead. */
const AHEAD_SECONDS = 3;
/** In a hidden tab, browsers may let timers run only once a minute. */
const AHEAD_HIDDEN_SECONDS = 90;
/** How long a browser may take to start audio before we call it unavailable. */
const START_TIMEOUT_MS = 2000;
/** Largest error in the end of the sleep fade, for example after the computer slept. */
const SLEEP_TOLERANCE_SECONDS = 0.5;

export interface Soundscape {
  /** true from the moment sound is asked for until it is turned off */
  readonly enabled: boolean;
  /** call from a user action; resolves false if audio is unavailable */
  enable(): Promise<boolean>;
  disable(): void;
  /** 0..1 */
  setVolume(v: number): void;
  setIntensity(v: number): void;
  /** schedule the 60 s fade ending at this wall-clock time; null cancels */
  setSleepAt(ms: number | null): void;
  dispose(): void;
}

/** Points for the sleep envelope, in seconds on the audio clock. */
export function sleepPath(now: number, end: number | null): [number, number][] {
  if (end === null) return [[now + FADE_SECONDS, 1]];
  const fadeStart = end - SLEEP_FADE_SECONDS;
  if (now + FADE_SECONDS < fadeStart) {
    return [
      [now + FADE_SECONDS, 1],
      [fadeStart, 1],
      [end, 0],
    ];
  }
  // The fade should be under way already: join it quickly.
  const join = now + 0.5;
  if (join >= end) return [[join, 0]];
  return [
    [join, (end - join) / SLEEP_FADE_SECONDS],
    [end, 0],
  ];
}

interface Audio {
  context: AudioContext;
  volume: GainNode;
  /** fades when turned on or off */
  power: Envelope;
  sleep: Envelope;
  sound: FireSound;
}

export function createSoundscape(seed: number): Soundscape {
  let audio: Audio | undefined;
  let enabled = false;
  let volume = 0;
  let intensity = 1;
  let sleepAt: number | null = null;
  /** end of the planned fade on the audio clock */
  let sleepEnd: number | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let suspendTimer: ReturnType<typeof setTimeout> | undefined;

  // Equal steps on the slider should sound like equal steps.
  const volumeGain = () => volume * volume;

  const open = (): Audio => {
    const context = new AudioContext({ latencyHint: 'playback' });
    const power = new GainNode(context, { gain: 0 });
    const sleep = new GainNode(context, { gain: 1 });
    const volume = new GainNode(context, { gain: volumeGain() });
    power.connect(sleep).connect(volume).connect(context.destination);
    context.addEventListener('statechange', tick);
    return {
      context,
      volume,
      power: createEnvelope(power.gain, 0),
      sleep: createEnvelope(sleep.gain, 1),
      sound: createFireSound(context, power, seed),
    };
  };

  const planSleep = ({ context, sleep }: Audio) => {
    const now = context.currentTime;
    sleepEnd = sleepAt === null ? null : now + (sleepAt - Date.now()) / 1000;
    sleep.follow(now, sleepPath(now, sleepEnd));
  };

  const tick = () => {
    if (!audio || !enabled || audio.context.state !== 'running') return;
    const now = audio.context.currentTime;
    if (sleepAt !== null && sleepEnd !== null) {
      // The audio clock stops while a computer sleeps; the wall clock does not.
      const expected = now + (sleepAt - Date.now()) / 1000;
      if (Math.max(expected, now) < Math.max(sleepEnd, now) - SLEEP_TOLERANCE_SECONDS) {
        planSleep(audio);
      }
      if (now > sleepEnd) return;
    }
    audio.sound.setIntensity(intensity);
    audio.sound.scheduleUntil(now + (document.hidden ? AHEAD_HIDDEN_SECONDS : AHEAD_SECONDS));
  };

  const onVisibility = () => {
    // Plan ahead at once: the next tick may be a minute away.
    if (document.hidden) tick();
    else resume();
  };
  // Phones interrupt audio for calls or when locked.
  const resume = () => {
    if (enabled && audio && audio.context.state !== 'running') {
      audio.context.resume().catch(() => {});
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  const close = () => {
    clearInterval(timer);
    clearTimeout(suspendTimer);
    audio?.sound.dispose();
    audio?.context.removeEventListener('statechange', tick);
    audio?.context.close().catch(() => {});
    audio = undefined;
    enabled = false;
  };

  const disable = () => {
    if (!audio || !enabled) return;
    enabled = false;
    clearInterval(timer);
    const { context, power } = audio;
    power.follow(context.currentTime, [[context.currentTime + FADE_SECONDS, 0]]);
    // Saves battery once it is silent.
    suspendTimer = setTimeout(() => context.suspend().catch(() => {}), FADE_SECONDS * 1000 + 200);
  };

  return {
    get enabled() {
      return enabled;
    },

    async enable() {
      if (enabled) return true;
      clearTimeout(suspendTimer);
      try {
        audio ??= open();
        enabled = true;
        const { context, power } = audio;
        // Without a user action, resume() may neither succeed nor fail, so do not wait for ever.
        await Promise.race([
          context.resume(),
          new Promise((resolve) => setTimeout(resolve, START_TIMEOUT_MS)),
        ]);
        if (context.state !== 'running') throw new Error('Audio did not start');
        // It may have been turned off again in the meantime.
        if (!enabled) return true;
        const now = context.currentTime;
        power.follow(now, [[now + FADE_SECONDS, 1]]);
        planSleep(audio);
        tick();
        clearInterval(timer);
        timer = setInterval(tick, TICK_MS);
        return true;
      } catch {
        close();
        return false;
      }
    },

    disable,

    setVolume(v) {
      volume = v;
      audio?.volume.gain.setTargetAtTime(volumeGain(), audio.context.currentTime, 0.05);
    },

    // Applied on the next tick; the fire changes slowly, and this is called for every frame.
    setIntensity(v) {
      intensity = v;
    },

    setSleepAt(ms) {
      sleepAt = ms;
      if (!audio) return;
      planSleep(audio);
      tick();
    },

    dispose() {
      document.removeEventListener('visibilitychange', onVisibility);
      close();
    },
  };
}
