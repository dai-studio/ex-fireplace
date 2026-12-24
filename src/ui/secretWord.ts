/** Calls back whenever the word is typed anywhere on the page, in capitals or not. */
export function listenForWord(word: string, action: () => void, signal: AbortSignal): void {
  let typed = '';
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      // Shift and other keys that write nothing do not interrupt the word.
      if (event.key.length !== 1) return;
      typed = (typed + event.key.toLowerCase()).slice(-word.length);
      if (typed !== word) return;
      typed = '';
      action();
    },
    { signal },
  );
}
