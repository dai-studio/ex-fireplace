import { smoothNoise } from '../core/noise';
import { createRandom } from '../core/random';
import { createCracklePlan } from './crackles';

/** Highest possible output: -3 dBFS, less a hair for rounding. */
export const CEILING = 0.7;
/** The limiter does not touch anything quieter than this. */
const KNEE = 0.45;
const NOISE_SECONDS = 23;
const SEAM_SECONDS = 0.5;
/** How often the slow swelling of the roar gets a new target. */
const GUST_STEP = 0.25;
/** The owner chose the sound at 0.66; a normal fire, at 0.8, should sound like that. */
const HEARD_INTENSITY = 0.66 / 0.8;

export interface FireSound {
  /** loudness of each part, for tuning */
  readonly levels: { roar: number; hiss: number; crackles: number };
  /** applies changed levels */
  refresh(): void;
  setIntensity(value: number): void;
  /** plans everything that sounds before this time on the audio clock */
  scheduleUntil(time: number): void;
  dispose(): void;
}

/** Passes quiet sound unchanged and bends loud peaks so they stay below CEILING. */
export function limiterCurve(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(4097);
  const room = CEILING - KNEE;
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    const size = Math.abs(x);
    curve[i] = Math.sign(x) * (size < KNEE ? size : KNEE + room * Math.tanh((size - KNEE) / room));
  }
  return curve;
}

/** Stereo noise that loops without a seam. `memory` near 1 gives a deep rumble, 0 white noise. */
function createNoise(context: BaseAudioContext, random: () => number, memory: number): AudioBuffer {
  const { sampleRate } = context;
  const length = Math.round(NOISE_SECONDS * sampleRate);
  const seam = Math.round(SEAM_SECONDS * sampleRate);
  const buffer = context.createBuffer(2, length, sampleRate);
  // Keeps the loudness equal whatever the memory.
  const scale = 0.25 * Math.sqrt(3 * (1 - memory * memory));
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    const head = new Float32Array(seam);
    let value = 0;
    const step = () => {
      value = memory * value + (random() * 2 - 1) * scale;
      return value;
    };
    for (let i = 0; i < 2000; i++) step();
    for (let i = 0; i < seam; i++) head[i] = step();
    for (let i = seam; i < length; i++) data[i] = step();
    // The end of the loop runs on into its start, while the start fades in.
    for (let i = 0; i < seam; i++) {
      const angle = (i / seam) * (Math.PI / 2);
      data[i] = Math.cos(angle) * step() + Math.sin(angle) * (head[i] ?? 0);
    }
  }
  return buffer;
}

/** A synthesised fire: roar, hiss, crackles and pops. Everything ends in `output`. */
export function createFireSound(
  context: BaseAudioContext,
  output: AudioNode,
  seed: number,
): FireSound {
  const random = createRandom(seed);
  const plan = createCracklePlan(random);
  const levels = { roar: 1, hiss: 1, crackles: 1 };
  let intensity = HEARD_INTENSITY;
  let planned = context.currentTime;

  const limiter = new WaveShaperNode(context, { curve: limiterCurve() });
  limiter.connect(output);

  const rumble = createNoise(context, random, 0.96);
  const white = createNoise(context, random, 0);
  const sources: AudioBufferSourceNode[] = [];
  const play = (buffer: AudioBuffer, playbackRate: number, target: AudioNode) => {
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate, loop: true });
    source.connect(target);
    source.start(0, random() * NOISE_SECONDS);
    sources.push(source);
  };

  // Layers of the same noise at different speeds repeat together only after many hours.
  // The lowest rumble is cut: small speakers cannot play it, and it would use up the headroom.
  const roarFilter = new BiquadFilterNode(context, { type: 'lowpass', frequency: 300, Q: 0.4 });
  const rumbleCut = new BiquadFilterNode(context, { type: 'highpass', frequency: 70, Q: 0.5 });
  const roarGain = new GainNode(context, { gain: 0 });
  const gusts = new GainNode(context, { gain: 1 });
  roarFilter.connect(rumbleCut).connect(roarGain).connect(gusts).connect(limiter);
  play(rumble, 1, roarFilter);
  play(rumble, 0.787, roarFilter);
  play(rumble, 0.893, roarFilter);

  const hissFilter = new BiquadFilterNode(context, { type: 'bandpass', frequency: 3000, Q: 0.6 });
  const hissGain = new GainNode(context, { gain: 0 });
  hissFilter.connect(hissGain).connect(gusts);
  play(white, 1, hissFilter);

  const crackle = (event: ReturnType<typeof plan>[number]) => {
    const { time, duration, pitch, level, pan, pop } = event;
    const start = Math.max(time, context.currentTime);
    const source = new AudioBufferSourceNode(context, { buffer: white });
    const filter = new BiquadFilterNode(context, {
      type: 'bandpass',
      frequency: pitch,
      Q: pop ? 1.6 : 0.9,
    });
    const envelope = new GainNode(context, { gain: 0 });
    const position = new StereoPannerNode(context, { pan });
    const peak = level * levels.crackles * (pop ? 2.75 : 1.875);
    // Wood snaps: an almost instant start, then a quick decay.
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(peak, start + 0.0008);
    envelope.gain.setTargetAtTime(0, start + 0.0008, duration / 5);
    source.connect(filter).connect(envelope).connect(position).connect(limiter);
    source.start(start, random() * (NOISE_SECONDS - 1), duration + 0.001);
    source.onended = () => position.disconnect();
  };

  const applyIntensity = () => {
    const now = context.currentTime;
    const ease = (param: AudioParam, value: number) => param.setTargetAtTime(value, now, 0.4);
    ease(roarFilter.frequency, 180 + 220 * intensity);
    ease(roarGain.gain, levels.roar * (0.003 + 0.017 * intensity));
    ease(hissGain.gain, levels.hiss * (0.012 + 0.042 * intensity));
  };
  applyIntensity();

  return {
    levels,
    refresh: applyIntensity,

    setIntensity(value) {
      const next = value * HEARD_INTENSITY;
      if (Math.abs(next - intensity) < 0.005) return;
      intensity = next;
      applyIntensity();
    },

    scheduleUntil(time) {
      const from = Math.max(planned, context.currentTime);
      if (time <= from) return;
      for (const event of plan(from, time, intensity)) crackle(event);
      for (let step = Math.ceil(from / GUST_STEP); step * GUST_STEP < time; step++) {
        const t = step * GUST_STEP;
        const gust = 0.22 * smoothNoise(t * 0.35, seed + 1) + 0.16 * smoothNoise(t * 1.9, seed + 2);
        gusts.gain.linearRampToValueAtTime(1 + gust, t);
      }
      planned = time;
    },

    dispose() {
      for (const source of sources) source.stop();
      limiter.disconnect();
    },
  };
}
