import { createFireSound } from '../audio/fireSound';

// Development only. With `npm run dev` running, open /src/dev/sound.html.

const AHEAD_SECONDS = 3;

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id}`);
  return found as T;
}

const values = { volume: 0.6, intensity: 0.8, roar: 1, hiss: 1, crackles: 1 };
type Value = keyof typeof values;

function start() {
  const context = new AudioContext();
  const master = new GainNode(context, { gain: 0 });
  master.connect(context.destination);
  const ours = new GainNode(context);
  const theirs = new GainNode(context, { gain: 0 });
  ours.connect(master);
  theirs.connect(master);
  const sound = createFireSound(context, ours, Math.floor(Math.random() * 65_536));
  const schedule = () => sound.scheduleUntil(context.currentTime + AHEAD_SECONDS);
  schedule();
  setInterval(schedule, 1000);
  return { context, master, ours, theirs, sound };
}

let audio: ReturnType<typeof start> | undefined;
let playing = false;

const play = element<HTMLButtonElement>('play');

function apply() {
  if (!audio) return;
  const { context, master, sound } = audio;
  master.gain.setTargetAtTime(playing ? values.volume ** 2 : 0, context.currentTime, 0.3);
  Object.assign(sound.levels, {
    roar: values.roar,
    hiss: values.hiss,
    crackles: values.crackles,
  });
  sound.setIntensity(values.intensity);
  sound.refresh();
}

function setPlaying(value: boolean) {
  audio ??= start();
  void audio.context.resume();
  playing = value;
  play.textContent = playing ? 'Stop' : 'Play';
  play.setAttribute('aria-pressed', String(playing));
  apply();
}
play.addEventListener('click', () => {
  if (audio) solo(audio.ours);
  setPlaying(!playing);
});

for (const [name, max] of [
  ['volume', 1],
  ['intensity', 1],
  ['roar', 2],
  ['hiss', 3],
  ['crackles', 2],
] as [Value, number][]) {
  const label = document.createElement('label');
  const text = document.createElement('span');
  const input = document.createElement('input');
  Object.assign(input, { type: 'range', min: 0, max, step: 0.01, value: values[name] });
  const show = () => {
    text.textContent = `${name}: ${values[name].toFixed(2)}`;
  };
  input.addEventListener('input', () => {
    values[name] = input.valueAsNumber;
    show();
    apply();
  });
  show();
  label.append(text, input);
  element('sliders').append(label);
}

element('copy').addEventListener('click', () =>
  navigator.clipboard.writeText(JSON.stringify(values, null, 2)),
);

// Blind comparison.
const a = element<HTMLButtonElement>('a');
const b = element<HTMLButtonElement>('b');
const reveal = element<HTMLButtonElement>('reveal');
const result = element('result');
let recording: AudioBufferSourceNode | undefined;
let recordingGain = 1;
let oursIsA = true;

function solo(chosen: GainNode) {
  if (!audio) return;
  const now = audio.context.currentTime;
  audio.ours.gain.setTargetAtTime(chosen === audio.ours ? 1 : 0, now, 0.1);
  audio.theirs.gain.setTargetAtTime(chosen === audio.theirs ? recordingGain : 0, now, 0.1);
}

function loudness(buffer: AudioBuffer): number {
  let sum = 0;
  let count = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    for (const sample of buffer.getChannelData(channel)) sum += sample * sample;
    count += buffer.length;
  }
  return Math.sqrt(sum / count);
}

async function renderOurs(): Promise<AudioBuffer> {
  const offline = new OfflineAudioContext(2, 48_000 * 20, 48_000);
  const sound = createFireSound(offline, offline.destination, 1);
  Object.assign(sound.levels, {
    roar: values.roar,
    hiss: values.hiss,
    crackles: values.crackles,
  });
  sound.setIntensity(values.intensity);
  sound.refresh();
  sound.scheduleUntil(20);
  return offline.startRendering();
}

element<HTMLInputElement>('file').addEventListener('change', async (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  audio ??= start();
  result.textContent = 'Preparing…';
  try {
    const buffer = await audio.context.decodeAudioData(await file.arrayBuffer());
    recordingGain = loudness(await renderOurs()) / loudness(buffer);
    recording?.stop();
    recording = new AudioBufferSourceNode(audio.context, { buffer, loop: true });
    recording.connect(audio.theirs);
    recording.start();
  } catch {
    result.textContent = 'This file could not be played.';
    return;
  }
  oursIsA = Math.random() < 0.5;
  for (const button of [a, b, reveal]) button.disabled = false;
  result.textContent = 'Ready. Switch between A and B, decide which is the real fire, then reveal.';
});

const choose = (button: HTMLButtonElement) => {
  if (!audio) return;
  solo((button === a) === oursIsA ? audio.ours : audio.theirs);
  setPlaying(true);
  a.setAttribute('aria-pressed', String(button === a));
  b.setAttribute('aria-pressed', String(button === b));
};
a.addEventListener('click', () => choose(a));
b.addEventListener('click', () => choose(b));
reveal.addEventListener('click', () => {
  result.textContent = oursIsA
    ? 'A is ours, B is the recording.'
    : 'A is the recording, B is ours.';
});
