export interface WakeLock {
  /** Keeps the screen on while true. A refusal, for example on low battery, is ignored. */
  setWanted(value: boolean): void;
  dispose(): void;
}

export const wakeLockSupported = () => 'wakeLock' in navigator;

export function createWakeLock(): WakeLock {
  let wanted = false;
  let requesting = false;
  let lock: WakeLockSentinel | null = null;

  const update = async () => {
    if (!wanted) {
      const held = lock;
      lock = null;
      await held?.release().catch(() => {});
      return;
    }
    if (requesting || document.hidden || !wakeLockSupported() || (lock && !lock.released)) return;
    requesting = true;
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {
      // Refused: the screen simply follows the device's own settings.
    }
    requesting = false;
    // It may have been switched off while the browser was deciding.
    if (!wanted) void update();
  };

  // Browsers release the lock when the page is hidden.
  document.addEventListener('visibilitychange', update);

  return {
    setWanted(value) {
      if (value === wanted) return;
      wanted = value;
      void update();
    },
    dispose() {
      document.removeEventListener('visibilitychange', update);
      wanted = false;
      void update();
    },
  };
}
