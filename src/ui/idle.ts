/** Reports when nobody has touched the page for a while, and when somebody does again. */
export function watchIdle(
  delayMs: number,
  /** true while the controls must stay, for example because a panel is open */
  isBusy: () => boolean,
  onChange: (idle: boolean) => void,
): () => void {
  const events = new AbortController();
  const options = { signal: events.signal, capture: true, passive: true };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let idle = false;
  let position = '';

  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (isBusy()) {
        wait();
      } else {
        idle = true;
        onChange(true);
      }
    }, delayMs);
  };
  const wake = () => {
    if (idle) {
      idle = false;
      onChange(false);
    }
    wait();
  };

  for (const type of ['pointerdown', 'pointerup', 'keydown', 'wheel', 'focusin', 'focusout']) {
    window.addEventListener(type, wake, options);
  }
  window.addEventListener(
    'pointermove',
    (event) => {
      // Browsers also send this when the page changes under a pointer that lies still.
      // Not the screen position: some browsers always report the same one.
      const next = `${event.clientX},${event.clientY}`;
      if (next === position) return;
      position = next;
      wake();
    },
    options,
  );
  wait();

  return () => {
    clearTimeout(timer);
    events.abort();
  };
}
