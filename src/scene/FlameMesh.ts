import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
} from 'three';
import { createRandom } from '../core/random';
import { palette } from '../palette';
import type { FireState } from '../types';

export interface FlameTuning {
  height: number;
  width: number;
  sway: number;
  speed: number;
  /** heat needed for the core, inner and middle colours */
  bands: [number, number, number];
}

export interface FlameMesh {
  readonly root: Group;
  /** starting values are the approved look; only the development panel changes them */
  readonly tuning: FlameTuning;
  update(state: Readonly<FireState>, time: number, reducedMotion: boolean): void;
  dispose(): void;
}

const REDUCED_SPEED = 0.4;
const GLOW_OPACITY = 0.25;

// Each tongue is a stack of rings closed by a tip. Enough of them to curve, few enough to see facets.
const RINGS = 16;
const SIDES = 9;

/** Relative radius at relative height `y`: a rounded base, a full belly and a slender, curved tip. */
function profile(y: number): number {
  const belly = 0.24;
  if (y < belly) return 0.5 + 0.5 * Math.sin((y / belly) * (Math.PI / 2));
  const t = (y - belly) / (1 - belly);
  return 0.8 * (0.5 + 0.5 * Math.cos(Math.PI * t)) + 0.2 * (1 - t);
}

// x, z, radius and height in metres; heat shifts the colour bands.
// Three rows give the fire depth: tall and cool at the back, short and hot at the front.
const TONGUES = [
  [-0.41, -0.17, 0.19, 0.5, 0.0],
  [-0.21, -0.2, 0.24, 0.76, 0.0],
  [0.03, -0.22, 0.27, 0.9, 0.0],
  [0.25, -0.2, 0.24, 0.8, 0.0],
  [0.42, -0.17, 0.19, 0.55, 0.0],

  [-0.34, -0.02, 0.19, 0.56, 0.06],
  [-0.13, 0.0, 0.22, 0.72, 0.18],
  [0.12, 0.01, 0.21, 0.64, 0.2],
  [0.35, -0.02, 0.19, 0.6, 0.06],

  [-0.48, 0.05, 0.12, 0.31, -0.04],
  [-0.27, 0.13, 0.15, 0.4, 0.1],
  [-0.04, 0.18, 0.17, 0.5, 0.3],
  [0.18, 0.15, 0.14, 0.38, 0.18],
  [0.45, 0.08, 0.13, 0.35, -0.02],
] as const;

// Noise layers scroll at these rates, in cells per second. A layer's cells are 1/rate of
// SCROLL_SPEED metres tall, so both sway layers climb the flame at SCROLL_SPEED.
const SCROLL_SPEED = 0.6;
const CELLS_PER_METRE = [2.0, 4.3] as const;
const BREATH_RATE = 0.7;

const vertexShader = /* glsl */ `
  uniform ivec3 uCell;
  uniform vec3 uFraction;
  uniform float uIntensity;
  uniform float uHeight;
  uniform float uWidth;
  uniform float uSway;
  attribute vec2 aBase;
  attribute vec3 aShape;
  attribute float aSeed;
  varying vec3 vView;
  varying float vHeight;
  varying float vHeat;
  varying vec3 vNormalSmooth;

  float hash(int cell, int seed) {
    uint h = (uint(cell) * 0x85ebca6bu) ^ (uint(seed) * 0xc2b2ae35u);
    h = (h ^ (h >> 16)) * 0x85ebca6bu;
    h = (h ^ (h >> 13)) * 0xc2b2ae35u;
    h ^= h >> 16;
    return float(h >> 8) / 8388607.5 - 1.0;
  }

  // The clock arrives as a whole cell plus a fraction, so it stays exact for days and never wraps.
  float noise(float x, int layer, int seed) {
    x += uFraction[layer];
    float cell = floor(x);
    float f = x - cell;
    int i = int(cell) + uCell[layer];
    return mix(hash(i, seed), hash(i + 1, seed), f * f * (3.0 - 2.0 * f));
  }

  void main() {
    int seed = int(aSeed) * 16;
    float size = pow(uIntensity, 0.8);
    float height = aShape.y * uHeight * size * (1.0 + 0.2 * noise(0.0, 2, seed));
    float y = position.y * height;

    float pulse = 1.0 + 0.16 * noise(y * ${CELLS_PER_METRE[1].toFixed(1)}, 1, seed + 1);
    vec2 side = position.xz * aShape.x * uWidth * mix(0.4, 1.0, size) * pulse;

    vec2 sway = vec2(
      0.78 * noise(y * ${CELLS_PER_METRE[0].toFixed(1)}, 0, seed + 2) + 0.22 * noise(y * ${CELLS_PER_METRE[1].toFixed(1)}, 1, seed + 3),
      0.5 * noise(y * ${CELLS_PER_METRE[0].toFixed(1)}, 0, seed + 4)
    );
    float bend = pow(position.y, 1.4);
    side += sway * uSway * bend * height;

    // Tongues lean toward the middle, so together they form one fire.
    vec2 base = aBase * (1.0 - 0.3 * bend) * mix(0.7, 1.0, size);
    vec4 view = modelViewMatrix * vec4(base.x + side.x, y, base.y + side.y, 1.0);
    vView = view.xyz;
    vHeight = position.y;
    vHeat = aShape.z;
    // Approximate rounded surface; the small constant keeps the tip, where xz is 0, valid.
    vec2 outward = position.xz / (length(position.xz) + 0.001);
    vNormalSmooth = normalMatrix * vec3(outward.x, 0.25, outward.y);
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColors[4];
  uniform vec3 uBands;
  varying vec3 vView;
  varying float vHeight;
  varying float vHeat;
  varying vec3 vNormalSmooth;

  void main() {
    vec3 normal = normalize(cross(dFdx(vView), dFdy(vView)));
    // Colours follow the rounded shape, so their edges curve; only the shading shows the facets.
    float facing = abs(dot(normalize(vNormalSmooth), normalize(vView)));
    // 1 along the middle of a tongue, falling evenly to 0 at its outline, so each colour
    // tapers to a point like a small flame of its own.
    float middle = 1.0 - sqrt(max(0.0, 1.0 - facing * facing));
    float heat = vHeat + 0.8 * (1.0 - vHeight) + 0.5 * middle - 0.3;

    vec3 color = heat > uBands.x ? uColors[0]
      : heat > uBands.y ? uColors[1]
      : heat > uBands.z ? uColors[2]
      : uColors[3];
    float light = 0.5 + 0.5 * dot(normal, normalize(vec3(-0.5, 0.6, 0.6)));
    gl_FragColor = vec4(color * mix(0.84, 1.0, light), 1.0);
    #include <colorspace_fragment>
  }
`;

function createGeometry(seed: number): BufferGeometry {
  const random = createRandom(seed);
  const position: number[] = [];
  const base: number[] = [];
  const shape: number[] = [];
  const seeds: number[] = [];
  const index: number[] = [];

  TONGUES.forEach(([x, z, radius, height, heat], tongue) => {
    const first = position.length / 3;
    const turn = random() * Math.PI * 2;
    const vertex = (px: number, py: number, pz: number) => {
      position.push(px, py, pz);
      base.push(x, z);
      shape.push(radius, height, heat);
      seeds.push(seed * TONGUES.length + tongue);
    };

    for (let ring = 0; ring < RINGS; ring++) {
      const y = ring / RINGS;
      for (let side = 0; side < SIDES; side++) {
        // Half a side of twist per ring avoids straight vertical edges.
        const angle = turn + ((side + ring / 2) / SIDES) * Math.PI * 2;
        const rough = profile(y) * (0.95 + 0.1 * random());
        vertex(Math.sin(angle) * rough, y, Math.cos(angle) * rough);
      }
    }
    vertex(0, 1, 0);

    const tip = first + RINGS * SIDES;
    for (let ring = 0; ring < RINGS; ring++) {
      for (let side = 0; side < SIDES; side++) {
        const a = first + ring * SIDES + side;
        const b = first + ring * SIDES + ((side + 1) % SIDES);
        if (ring === RINGS - 1) index.push(a, b, tip);
        else index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
      }
    }
  });

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('aBase', new BufferAttribute(new Float32Array(base), 2));
  geometry.setAttribute('aShape', new BufferAttribute(new Float32Array(shape), 3));
  geometry.setAttribute('aSeed', new BufferAttribute(new Float32Array(seeds), 1));
  geometry.setIndex(index);
  return geometry;
}

function createGlowTexture(): DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = ((i % size) + 0.5) / (size / 2) - 1;
    const y = (Math.floor(i / size) + 0.5) / (size / 2) - 1;
    const f = Math.max(0, 1 - Math.hypot(x, y));
    data.fill(255, i * 4, i * 4 + 3);
    data[i * 4 + 3] = Math.round(255 * f * f);
  }
  const texture = new DataTexture(data, size, size);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** `seed` is a whole number below 65,536. */
export function createFlameMesh(seed: number): FlameMesh {
  const tuning: FlameTuning = {
    height: 1,
    width: 1,
    sway: 0.42,
    speed: 1,
    bands: [0.88, 0.62, 0.36],
  };

  const cell = new Int32Array(3);
  const fraction = new Float32Array(3);
  const uniforms = {
    uCell: { value: cell },
    uFraction: { value: fraction },
    uIntensity: { value: 1 },
    uHeight: { value: 1 },
    uWidth: { value: 1 },
    uSway: { value: 1 },
    uBands: { value: tuning.bands },
    uColors: {
      value: [palette.flameCore, palette.flameInner, palette.flameMiddle, palette.flameOuter].map(
        (hex) => new Color(hex),
      ),
    },
  };

  const geometry = createGeometry(seed);
  const material = new ShaderMaterial({ uniforms, vertexShader, fragmentShader });
  const flames = new Mesh(geometry, material);
  // The shader moves vertices, so three.js cannot know the real bounds.
  flames.frustumCulled = false;

  const glowTexture = createGlowTexture();
  const glowMaterial = new SpriteMaterial({
    map: glowTexture,
    color: palette.firelight,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const glow = new Sprite(glowMaterial);
  glow.position.set(0, 0.4, -0.4);
  glow.scale.set(3.4, 2.8, 1);

  // The flames rise from among the logs.
  flames.position.y = 0.09;

  const root = new Group();
  root.add(glow, flames);

  // Flame clock in seconds; runs slower than real time when motion is reduced.
  let clock = 0;
  let lastTime = 0;

  const scroll = (layer: 0 | 1 | 2, cells: number) => {
    const whole = Math.floor(cells);
    cell[layer] = whole;
    fraction[layer] = cells - whole;
  };

  return {
    root,
    tuning,

    update(state, time, reducedMotion) {
      clock += (time - lastTime) * tuning.speed * (reducedMotion ? REDUCED_SPEED : 1);
      lastTime = time;
      // Moving backwards through the noise makes the pattern climb.
      scroll(0, -clock * SCROLL_SPEED * CELLS_PER_METRE[0]);
      scroll(1, -clock * SCROLL_SPEED * CELLS_PER_METRE[1]);
      scroll(2, clock * BREATH_RATE);

      uniforms.uIntensity.value = state.intensity;
      uniforms.uHeight.value = tuning.height;
      uniforms.uWidth.value = tuning.width;
      uniforms.uSway.value = tuning.sway;
      glowMaterial.opacity = GLOW_OPACITY * state.intensity;
    },

    dispose() {
      geometry.dispose();
      material.dispose();
      glowTexture.dispose();
      glowMaterial.dispose();
    },
  };
}
