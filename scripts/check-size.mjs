// Fails when the production build exceeds the NFR-2 download limits.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const LIMIT_JS = 250_000;
const LIMIT_TOTAL = 350_000;
const dist = join(import.meta.dirname, '..', 'dist');

let js = 0;
let total = 0;
for (const entry of readdirSync(dist, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const size = gzipSync(readFileSync(join(entry.parentPath, entry.name))).length;
  total += size;
  if (entry.name.endsWith('.js')) js += size;
}

const kb = (bytes) => `${(bytes / 1000).toFixed(1)} kB`;
console.log(
  `JavaScript ${kb(js)} of ${kb(LIMIT_JS)}, total ${kb(total)} of ${kb(LIMIT_TOTAL)} (gzipped)`,
);
if (js > LIMIT_JS || total > LIMIT_TOTAL) {
  console.error('Download size limit exceeded (NFR-2).');
  process.exit(1);
}
