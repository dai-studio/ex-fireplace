/** Current state of the fire. Held in memory only; a reload starts a fresh fire. */
export interface FireState {
  phase: 'burning' | 'dimming' | 'asleep';
  /** 0.05..1, smoothed; drives all visuals and sound */
  intensity: number;
  /** epoch milliseconds */
  sleepAt: number | null;
}

/** Preferences kept on the device. Whether sound is on is deliberately not stored. */
export interface Settings {
  version: 1;
  /** 0..1 */
  volume: number;
  quality: 'auto' | 'low' | 'medium' | 'high';
  motion: 'system' | 'full' | 'reduced';
  keepAwake: boolean;
  shortcuts: boolean;
}
