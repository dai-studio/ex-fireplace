import { defineConfig } from 'vitest/config';
import { headersPlugin } from './scripts/headers';

export default defineConfig({
  plugins: [headersPlugin()],
  build: {
    // The licences of everything in the bundle, linked from the settings panel.
    license: { fileName: 'licenses.txt' },
    // All supported browsers preload modules natively, and the page must not fetch after load (NFR-6).
    modulePreload: { polyfill: false },
    // scripts/check-size.mjs enforces the real limit, on gzipped size.
    chunkSizeWarningLimit: 1000,
  },
  test: {
    include: ['src/**/*.test.ts'],
    // Lets a test read controls.css.
    css: true,
  },
});
