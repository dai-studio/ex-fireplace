import { expect, test, vi } from 'vitest';
import { createEnvelope } from './envelope';
import { sleepPath } from './Soundscape';

const param = () => ({
  cancelScheduledValues: vi.fn(),
  setValueAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
});

test('changes course from where it is', () => {
  const target = param();
  const envelope = createEnvelope(target, 0);
  envelope.follow(10, [[12, 1]]);
  expect(envelope.valueAt(10)).toBe(0);
  expect(envelope.valueAt(11)).toBe(0.5);
  expect(envelope.valueAt(50)).toBe(1);
  envelope.follow(11, [[13, 0]]);
  expect(target.setValueAtTime).toHaveBeenLastCalledWith(0.5, 11);
  expect(envelope.valueAt(12)).toBe(0.25);
  expect(envelope.valueAt(13)).toBe(0);
});

test('the sleep fade starts 60 s before the end and reaches silence on time', () => {
  const envelope = createEnvelope(param(), 1);
  envelope.follow(100, sleepPath(100, 1000));
  expect(envelope.valueAt(940)).toBe(1);
  expect(envelope.valueAt(970)).toBeCloseTo(0.5);
  expect(envelope.valueAt(1000)).toBe(0);

  // Cancelled halfway: back to full in 2 s, without a jump.
  envelope.follow(970, sleepPath(970, null));
  expect(envelope.valueAt(970)).toBeCloseTo(0.5);
  expect(envelope.valueAt(971)).toBeCloseTo(0.75);
  expect(envelope.valueAt(972)).toBe(1);
});

test('a sleep time that is near or past still ends in silence', () => {
  const envelope = createEnvelope(param(), 1);
  envelope.follow(100, sleepPath(100, 110));
  expect(envelope.valueAt(101)).toBeLessThan(0.2);
  expect(envelope.valueAt(110)).toBe(0);
  envelope.follow(200, sleepPath(200, 150));
  expect(envelope.valueAt(202)).toBe(0);
});
