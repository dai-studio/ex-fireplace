import type { App } from '../core/App';

/**
 * Test build only, for judging speed on real devices (NFR-1): open the page with ?measure=300
 * and keep it in view for 300 seconds. The result stays on screen.
 */
export function measure(app: App, seconds: number): void {
  const intervals: number[] = [];
  let last: number | null = null;
  let interrupted = 0;

  const panel = document.createElement('pre');
  panel.style.cssText =
    'position:fixed;top:12px;left:12px;margin:0;padding:10px 14px;border-radius:10px;background:#241619e6;font:14px/1.5 ui-monospace,monospace;white-space:pre-wrap';
  panel.textContent = `Measuring for ${seconds} s. Keep this page in view.`;
  document.body.append(panel);

  // The screen's own rate: no page can draw faster than it.
  const callbacks: number[] = [];
  let lastCallback: number | null = null;
  let request = requestAnimationFrame(function watch(now) {
    if (lastCallback !== null) callbacks.push(now - lastCallback);
    lastCallback = now;
    request = requestAnimationFrame(watch);
  });

  const stopWatching = app.onDraw((now) => {
    if (last !== null) intervals.push(now - last);
    last = now;
  });
  document.addEventListener('visibilitychange', () => {
    last = null;
    interrupted++;
  });

  setTimeout(() => {
    stopWatching();
    cancelAnimationFrame(request);
    const pace = callbacks.sort((a, b) => a - b)[callbacks.length >> 1] ?? 0;
    const sorted = [...intervals].sort((a, b) => a - b);
    const at = (share: number) => (sorted[Math.floor(sorted.length * share)] ?? 0).toFixed(1);
    const { innerWidth, innerHeight, devicePixelRatio } = window;
    panel.textContent = [
      `95% of frame intervals at or below ${at(0.95)} ms`,
      `median ${at(0.5)} ms, 99% ${at(0.99)} ms, longest ${at(1 - 1e-9)} ms`,
      `${sorted.length} frames in ${seconds} s, quality ${app.tier}`,
      `screen ${Math.round(1000 / pace)} Hz`,
      `window ${innerWidth}x${innerHeight}, pixel ratio ${devicePixelRatio}`,
      `graphics: ${app.view?.graphics}`,
      interrupted ? 'NOT VALID: the page was hidden during the measurement' : 'not interrupted',
    ].join('\n');
  }, seconds * 1000);
}
