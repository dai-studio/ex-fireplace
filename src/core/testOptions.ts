export interface TestOptions {
  seed?: number;
  /** show one still frame, this many seconds after the start */
  freeze?: number;
  /** hold the fire at this intensity */
  intensity?: number;
  /** record frame times for this many seconds */
  measure?: number;
}

/** Reads ?seed, ?freeze, ?intensity and ?measure. Builds other than the test build ignore them. */
export function readTestOptions(search: string): TestOptions {
  if (import.meta.env.MODE !== 'test') return {};
  const params = new URLSearchParams(search);
  const options: TestOptions = {};
  for (const key of ['seed', 'freeze', 'intensity', 'measure'] as const) {
    const value = Number.parseFloat(params.get(key) ?? '');
    if (Number.isFinite(value)) options[key] = value;
  }
  return options;
}
