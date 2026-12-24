import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/**
 * The Cloudflare `_headers` file for a built page. Inline styles are allowed by their hash.
 * `no-transform` keeps Cloudflare from adding its analytics script to the page.
 * The page itself fetches nothing; `connect-src 'self'` lets Lighthouse read robots.txt from inside it.
 */
export function createHeaders(html: string): string {
  const hashes = Array.from(
    html.matchAll(/<style>(.*?)<\/style>/gs),
    ([, css = '']) => `'sha256-${createHash('sha256').update(css).digest('base64')}'`,
  );
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    ["style-src 'self'", ...hashes].join(' '),
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');

  return `/*
  Content-Security-Policy: ${policy}
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Strict-Transport-Security: max-age=31536000

/
  Cache-Control: no-cache, no-transform

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;
}

export function headersPlugin(): Plugin {
  let outDir = '';
  return {
    name: 'cloudflare-headers',
    apply: 'build',
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
    },
    closeBundle() {
      const html = readFileSync(join(outDir, 'index.html'), 'utf8');
      writeFileSync(join(outDir, '_headers'), createHeaders(html));
    },
  };
}
