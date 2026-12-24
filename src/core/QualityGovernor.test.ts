import { expect, test, vi } from 'vitest';
import { createQualityGovernor, type QualityGovernor } from './QualityGovernor';

function feed(governor: QualityGovernor, frameMs: number, seconds: number) {
  for (let t = 0; t < seconds * 1000; t += frameMs) governor.sample(frameMs);
}

// 60, 50, 144 and 120 Hz displays, all keeping up.
test.each([16.7, 20.5, 6.9, 8.3])('frames of %d ms keep the tier', (frameMs) => {
  const governor = createQualityGovernor('high');
  feed(governor, frameMs, 60);
  expect(governor.tier).toBe('high');
});

test('sustained slow frames step down one tier at a time, never back up', () => {
  const governor = createQualityGovernor('high');
  const changed = vi.fn();
  governor.onChange(changed);
  feed(governor, 25, 5.2);
  expect(governor.tier).toBe('medium');
  feed(governor, 25, 3.2);
  expect(governor.tier).toBe('low');
  feed(governor, 8, 120);
  expect(governor.tier).toBe('low');
  expect(changed.mock.calls).toEqual([['medium'], ['low']]);
});

test('ignores slow frames in the first 2 seconds, and pauses', () => {
  const governor = createQualityGovernor('high');
  feed(governor, 40, 1.9);
  feed(governor, 16, 1);
  governor.sample(500);
  governor.sample(60_000);
  feed(governor, 16, 30);
  expect(governor.tier).toBe('high');
});

test('a fixed choice stays, and auto starts over', () => {
  const governor = createQualityGovernor('medium');
  governor.setQuality('high');
  feed(governor, 40, 30);
  expect(governor.tier).toBe('high');
  governor.setQuality('auto');
  expect(governor.tier).toBe('medium');
  feed(governor, 40, 30);
  expect(governor.tier).toBe('low');
});

test('steps down on a device that needs longer than a pause for every frame', () => {
  const governor = createQualityGovernor('high');
  feed(governor, 400, 30);
  expect(governor.tier).toBe('low');
});
