import { expect, test } from '@playwright/test';
import { strings } from '../src/strings';
import { preferLowQuality } from './helpers';

// T-10, the part that needs no deployed site: runs against Cloudflare's local server.
test('sends the security and cache headers', async ({ request }) => {
  const page = await request.get('/');
  const headers = page.headers();
  const policy = headers['content-security-policy'] ?? '';
  for (const part of ["default-src 'none'", "script-src 'self'", "connect-src 'self'"]) {
    expect(policy).toContain(part);
  }
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).not.toContain('unsafe');
  expect(headers).toMatchObject({
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'strict-transport-security': 'max-age=31536000',
    'cache-control': 'no-cache, no-transform',
  });

  const script = (await page.text()).match(/\/assets\/[^"]+\.js/)?.[0] ?? 'missing';
  const asset = await request.get(script);
  expect(asset.ok()).toBe(true);
  expect(asset.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
});

test('stays quiet and private while every control is used', async ({ page, context }) => {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (/Content.Security.Policy/i.test(m.text())) problems.push(m.text());
  });
  await preferLowQuality(page);
  await page.goto('/');
  await page.getByRole('button', { name: strings.soundHint }).waitFor();
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));

  await page.getByRole('button', { name: strings.soundHint }).click();
  await page.getByRole('slider', { name: strings.volume }).fill('30');
  await page.getByRole('button', { name: strings.timer }).click();
  await page.getByRole('radio', { name: '30 minutes' }).check();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: strings.settings }).click();
  await page.getByRole('radio', { name: strings.qualityMedium }).check();
  await page.waitForTimeout(500);

  expect(requests).toEqual([]);
  expect(problems).toEqual([]);
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['fireplace.settings']);
  // The inline styles were allowed.
  await expect(page.locator('#stage')).toHaveCSS('position', 'fixed');
});

test('links the licences of the bundled code from the settings', async ({ page, request }) => {
  await preferLowQuality(page);
  await page.goto('/');
  await page.getByRole('button', { name: strings.settings }).click();
  const link = page.getByRole('link', { name: strings.licences });
  const opened = page.waitForEvent('popup');
  await link.click();
  await expect((await opened).locator('body')).toContainText('three.js authors');
  // The fire is still there.
  await expect(page.getByRole('group', { name: strings.controls })).toBeVisible();

  const file = await request.get('/licenses.txt');
  expect(file.headers()['content-type']).toContain('text/plain');
  const text = await file.text();
  expect(text).toContain('three - ');
  expect(text).toContain('Permission is hereby granted');
});

test('serves the picture for preview cards at the size the page promises', async ({ request }) => {
  const image = await request.get('/og-image.jpg');
  expect(image.ok()).toBe(true);
  expect(image.headers()['content-type']).toBe('image/jpeg');
  const bytes = await image.body();
  // The frame header of a JPEG holds its height and width.
  const frame = bytes.indexOf(Buffer.from([0xff, 0xc0]));
  expect([bytes.readUInt16BE(frame + 7), bytes.readUInt16BE(frame + 5)]).toEqual([1200, 630]);
});

test('tells search engines and language models about the site', async ({ request }) => {
  for (const [path, text] of [
    ['/robots.txt', 'User-agent: *\nAllow: /\n'],
    ['/llms.txt', '# Fireplace\n'],
  ] as const) {
    const file = await request.get(path);
    expect(file.ok()).toBe(true);
    expect(file.headers()['content-type']).toContain('text/plain');
    expect(await file.text()).toContain(text);
  }
});

// Lighthouse reads robots.txt from inside the page, so the policy must allow that.
test('lets a scanner in the page read robots.txt', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Uses the protocol of Chromium.');
  await page.goto('/');
  const client = await page.context().newCDPSession(page);
  const { frameTree } = await client.send('Page.getFrameTree');
  const { resource } = await client.send('Network.loadNetworkResource', {
    frameId: frameTree.frame.id,
    url: new URL('/robots.txt', page.url()).href,
    options: { disableCache: true, includeCredentials: false },
  });
  expect(resource).toMatchObject({ success: true, httpStatusCode: 200 });
});
