import type { Settings } from '../types';

export const SETTINGS_KEY = 'fireplace.settings';
const SAVE_DELAY_MS = 300;

export const defaultSettings: Readonly<Settings> = {
  version: 1,
  volume: 0.6,
  quality: 'auto',
  motion: 'system',
  keepAwake: false,
  shortcuts: true,
};

export interface SettingsStore {
  get(): Readonly<Settings>;
  set(patch: Partial<Omit<Settings, 'version'>>): void;
  subscribe(fn: (s: Readonly<Settings>) => void): () => void;
  /** saves a waiting change now, for when the page closes */
  flush(): void;
}

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.find((option) => option === value) ?? fallback;

/** Keeps every valid field and replaces the rest with defaults. */
function clean(input: unknown): Settings {
  const defaults = { ...defaultSettings };
  if (typeof input !== 'object' || input === null) return defaults;
  const data = input as Record<string, unknown>;
  if (data.version !== 1) return defaults;
  return {
    version: 1,
    volume:
      typeof data.volume === 'number' && Number.isFinite(data.volume)
        ? Math.min(1, Math.max(0, data.volume))
        : defaults.volume,
    quality: oneOf(data.quality, ['auto', 'low', 'medium', 'high'], defaults.quality),
    motion: oneOf(data.motion, ['system', 'full', 'reduced'], defaults.motion),
    keepAwake: typeof data.keepAwake === 'boolean' ? data.keepAwake : defaults.keepAwake,
    shortcuts: typeof data.shortcuts === 'boolean' ? data.shortcuts : defaults.shortcuts,
  };
}

/** `openStorage` is a function because merely reading window.localStorage can throw. */
export function createSettingsStore(
  openStorage: () => Pick<Storage, 'getItem' | 'setItem'> = () => window.localStorage,
): SettingsStore {
  const load = () => {
    try {
      return clean(JSON.parse(openStorage().getItem(SETTINGS_KEY) ?? 'null'));
    } catch {
      return clean(null);
    }
  };

  let settings = load();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<(s: Readonly<Settings>) => void>();

  const save = () => {
    timer = undefined;
    try {
      openStorage().setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Storage is full or blocked: carry on with the settings in memory.
    }
  };

  return {
    get: () => settings,

    set(patch) {
      settings = clean({ ...settings, ...patch });
      timer ??= setTimeout(save, SAVE_DELAY_MS);
      for (const listener of listeners) listener(settings);
    },

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    flush() {
      if (timer === undefined) return;
      clearTimeout(timer);
      save();
    },
  };
}
