import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createSettingsStore, defaultSettings, SETTINGS_KEY } from './SettingsStore';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function memory(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(SETTINGS_KEY, initial);
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => void data.set(key, value)),
  };
}

test.each([
  ['no data', undefined],
  ['invalid JSON', '{oops'],
  ['a non-object', '42'],
  ['null', 'null'],
  ['an unknown version', JSON.stringify({ ...defaultSettings, version: 2, volume: 0.1 })],
])('%s gives the defaults', (_, stored) => {
  expect(createSettingsStore(() => memory(stored)).get()).toEqual(defaultSettings);
});

test('keeps valid fields and repairs the others', () => {
  const stored = { version: 1, volume: 7, quality: 'ultra', motion: 'reduced', keepAwake: 'yes' };
  expect(createSettingsStore(() => memory(JSON.stringify(stored))).get()).toEqual({
    ...defaultSettings,
    volume: 1,
    motion: 'reduced',
  });
});

test('saves changes, at most once every 300 ms, and loads them again', () => {
  const storage = memory();
  const store = createSettingsStore(() => storage);
  for (let i = 0; i <= 10; i++) store.set({ volume: i / 10 });
  store.set({ quality: 'low' });
  expect(storage.setItem).not.toHaveBeenCalled();
  vi.advanceTimersByTime(300);
  expect(storage.setItem).toHaveBeenCalledTimes(1);
  expect(createSettingsStore(() => storage).get()).toEqual({
    ...defaultSettings,
    volume: 1,
    quality: 'low',
  });
});

test('flush saves a waiting change at once, and only then', () => {
  const storage = memory();
  const store = createSettingsStore(() => storage);
  store.flush();
  expect(storage.setItem).not.toHaveBeenCalled();
  store.set({ volume: 0.2 });
  store.flush();
  vi.advanceTimersByTime(1000);
  expect(storage.setItem).toHaveBeenCalledTimes(1);
});

test('tells subscribers until they leave', () => {
  const store = createSettingsStore(() => memory());
  const listener = vi.fn();
  const leave = store.subscribe(listener);
  store.set({ volume: 0.3 });
  leave();
  store.set({ volume: 0.4 });
  expect(listener).toHaveBeenCalledTimes(1);
  expect(listener).toHaveBeenCalledWith({ ...defaultSettings, volume: 0.3 });
});

test('works in memory when storage is blocked', () => {
  const blocked = () => {
    throw new Error('Access denied');
  };
  for (const open of [blocked, () => ({ getItem: blocked, setItem: blocked })]) {
    const store = createSettingsStore(open);
    expect(store.get()).toEqual(defaultSettings);
    store.set({ volume: 0.5 });
    vi.advanceTimersByTime(300);
    expect(store.get().volume).toBe(0.5);
  }
});
