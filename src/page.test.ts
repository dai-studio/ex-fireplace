import { expect, test } from 'vitest';
import html from '../index.html?raw';
import { palette } from './palette';
import { strings } from './strings';
import builtWith from './ui/builtWith.css?raw';
import controls from './ui/controls.css?raw';

test('index.html uses the shared colours and strings', () => {
  expect(html).toContain(`--background: ${palette.background.toLowerCase()};`);
  expect(html).toContain(`--text: ${palette.uiText.toLowerCase()};`);
  expect(html).toContain(`--panel: ${palette.uiPanel.toLowerCase()};`);
  expect(html).toContain(`<meta name="theme-color" content="${palette.background}"`);
  expect(html).toContain(`<title>${strings.title}</title>`);
  expect(html).toContain(`aria-label="${strings.canvasLabel}"`);
  expect(html).toContain(`aria-label="${strings.stillLabel}"`);
  expect(html).toContain(strings.noScript);
  expect(html).toContain(`>${strings.builtWith} <b>${strings.maker}</b></a`);

  const drawing = html.slice(html.indexOf('<svg viewBox'), html.lastIndexOf('</svg>'));
  const colors: string[] = Object.values(palette);
  const used = drawing.match(/#[0-9A-F]{6}/gi) ?? [];
  expect(used.length).toBeGreaterThan(50);
  expect(used.filter((color) => !colors.includes(color))).toEqual([]);
});

test('index.html has no inline style attributes, which the security policy blocks', () => {
  expect(html).not.toMatch(/\sstyle=/);
});

test.each([
  ['controls.css', controls],
  ['builtWith.css', builtWith],
])('%s uses the shared colours', (_, css) => {
  const colors = Object.values(palette).map((color) => color.toLowerCase());
  const used = css.match(/#[0-9a-f]{6}\b/gi) ?? [];
  expect(used.filter((color) => !colors.includes(color))).toEqual([]);
  const text = palette.uiText.match(/[0-9A-F]{2}/g)?.map((pair) => Number.parseInt(pair, 16));
  const mixed = css.match(/(?<=rgb\()[\d ]+(?= \/)/g) ?? [];
  expect(mixed.length).toBeGreaterThan(0);
  expect(new Set(mixed)).toEqual(new Set([text?.join(' ')]));
});

test('the preview cards for Open Graph and Twitter tell the same story', () => {
  const found = html.matchAll(
    /<meta\s+(?:property|name)="((?:og|twitter):[^"]+)"\s+content="([^"]+)"/g,
  );
  const meta = Object.fromEntries([...found].map(([, name, content]) => [name, content]));
  const home = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];

  expect(home).toBe('https://fireplace.by.dai.studio/');
  expect(meta['og:url']).toBe(home);
  expect(meta['og:site_name']).toBe(strings.title);
  expect(meta['og:image']).toBe(`${home}og-image.jpg`);
  expect(meta['twitter:card']).toBe('summary_large_image');
  for (const part of ['title', 'description', 'image', 'image:alt']) {
    expect(meta[`og:${part}`]).toBeTruthy();
    expect(meta[`twitter:${part}`]).toBe(meta[`og:${part}`]);
  }
});
