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
  Vector4,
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
  /** keeps the glow behind the flames inside the stove */
  enclose(enclosed: boolean): void;
  update(state: Readonly<FireState>, time: number, reducedMotion: boolean): void;
  dispose(): void;
}

const REDUCED_SPEED = 0.4;
const GLOW_OPACITY = 0.25;
/** How solid the core, inner, middle and outer colours are: 30, 50, 60 and 70% transparent. */
const OPACITY = [0.7, 0.5, 0.4, 0.3] as const;

/** Relative radius at relative height `y`: a rounded base, a full belly and a slender, curved tip. */
function profile(y: number, belly: number, foot: number): number {
  if (y < belly) return foot + (1 - foot) * Math.sin((y / belly) * (Math.PI / 2));
  const t = (y - belly) / (1 - belly);
  return 0.8 * (0.5 + 0.5 * Math.cos(Math.PI * t)) + 0.2 * (1 - t);
}

interface Tongue {
  x: number;
  z: number;
  /** starts this much higher than the others, in metres */
  up?: number;
  /** metres */
  radius: number;
  height: number;
  /** shifts the colour bands */
  heat?: number;
  /** depth relative to width; low values make a sheet */
  depth?: number;
  /** height of the widest part, from 0 to 1 */
  belly?: number;
  /** width at the bottom, from 0 to 1 */
  foot?: number;
  /** sideways reach of the tip, relative to the height */
  lean?: number;
  /** strength of the S-shaped bend */
  curl?: number;
  /** how much the height swells and sinks */
  surge?: number;
  /** breaks off the fire, rises and burns out, again and again */
  free?: boolean;
}

// Drawn in this order, so from back to front: they are transparent and must blend that way.
// Broad sheets at the back, twisting tongues in the middle, low licks along the front.
const TONGUES: Tongue[] = [
  {
    x: -0.2,
    z: -0.24,
    radius: 0.33,
    height: 0.78,
    depth: 0.4,
    belly: 0.3,
    lean: -0.12,
    curl: 0.12,
    surge: 0.35,
  },
  {
    x: 0.22,
    z: -0.22,
    radius: 0.36,
    height: 0.92,
    depth: 0.38,
    belly: 0.36,
    lean: 0.1,
    curl: -0.14,
    surge: 0.35,
  },
  { x: 0.0, z: -0.2, radius: 0.2, height: 0.9, belly: 0.2, lean: -0.1, curl: 0.2, surge: 0.28 },
  {
    x: -0.44,
    z: -0.14,
    radius: 0.13,
    height: 0.61,
    belly: 0.16,
    lean: 0.3,
    curl: 0.16,
    surge: 0.55,
  },
  {
    x: 0.46,
    z: -0.14,
    radius: 0.15,
    height: 0.5,
    belly: 0.34,
    lean: -0.34,
    curl: -0.1,
    surge: 0.55,
  },

  { x: -0.1, z: -0.1, radius: 0.07, height: 0.22, free: true },
  { x: 0.16, z: -0.1, radius: 0.055, height: 0.26, free: true },
  { x: -0.28, z: -0.08, radius: 0.05, height: 0.16, free: true },

  { x: -0.27, z: 0.0, radius: 0.2, height: 0.87, belly: 0.18, lean: 0.22, curl: -0.2, surge: 0.5 },
  {
    x: 0.07,
    z: 0.0,
    radius: 0.33,
    height: 0.87,
    heat: 0.12,
    depth: 0.55,
    belly: 0.4,
    lean: -0.08,
    curl: 0.12,
    surge: 0.35,
  },
  { x: 0.31, z: 0.02, radius: 0.12, height: 0.83, belly: 0.14, lean: -0.1, curl: 0.24, surge: 0.6 },

  { x: 0.05, z: 0.06, radius: 0.06, height: 0.18, free: true },
  { x: 0.3, z: 0.06, radius: 0.045, height: 0.14, free: true },
  { x: -0.12, z: 0.08, radius: 0.045, height: 0.2, free: true },

  { x: -0.52, z: 0.06, radius: 0.08, height: 0.24, lean: -0.3, curl: 0.1, surge: 0.7 },
  {
    x: -0.08,
    z: 0.14,
    radius: 0.3,
    height: 0.66,
    heat: 0.2,
    depth: 0.5,
    belly: 0.42,
    lean: 0.14,
    curl: 0.1,
    surge: 0.4,
  },
  {
    x: 0.2,
    z: 0.16,
    radius: 0.11,
    height: 0.54,
    heat: 0.08,
    belly: 0.2,
    lean: 0.34,
    curl: -0.16,
    surge: 0.6,
  },
  {
    x: -0.33,
    z: 0.15,
    radius: 0.09,
    height: 0.38,
    belly: 0.2,
    lean: -0.36,
    curl: 0.18,
    surge: 0.7,
  },
  { x: 0.5, z: 0.08, radius: 0.09, height: 0.35, belly: 0.22, lean: 0.2, curl: -0.2, surge: 0.7 },

  // In front of the base log, licking up from its underside, clear of the grate bars.
  {
    x: -0.38,
    z: 0.31,
    up: 0.055,
    radius: 0.09,
    height: 0.4,
    belly: 0.2,
    foot: 0.08,
    lean: 0.24,
    curl: -0.16,
    surge: 0.6,
  },
  {
    x: 0.24,
    z: 0.31,
    up: 0.055,
    radius: 0.13,
    height: 0.44,
    depth: 0.6,
    belly: 0.3,
    foot: 0.08,
    lean: -0.2,
    curl: 0.16,
    surge: 0.5,
  },
  {
    x: -0.09,
    z: 0.33,
    up: 0.055,
    radius: 0.16,
    height: 0.5,
    depth: 0.5,
    belly: 0.26,
    foot: 0.08,
    lean: 0.1,
    curl: 0.18,
    surge: 0.5,
  },
  {
    x: 0.43,
    z: 0.32,
    up: 0.055,
    radius: 0.07,
    height: 0.28,
    belly: 0.2,
    foot: 0.08,
    lean: -0.3,
    curl: -0.14,
    surge: 0.7,
  },
  {
    x: -0.24,
    z: 0.36,
    up: 0.055,
    radius: 0.06,
    height: 0.24,
    belly: 0.2,
    foot: 0.08,
    lean: -0.2,
    curl: 0.2,
    surge: 0.7,
  },
];

// Noise layers scroll at these rates, in cells per second. A layer's cells are 1/rate of
// SCROLL_SPEED metres tall, so both sway layers climb the flame at SCROLL_SPEED.
const SCROLL_SPEED = 0.6;
const CELLS_PER_METRE = [2.0, 4.3] as const;
const BREATH_RATE = 1.1;
/** How often a free lick breaks off, per second. */
const LICK_RATE = 0.7;

const vertexShader = /* glsl */ `
  uniform ivec4 uCell;
  uniform vec4 uFraction;
  uniform float uIntensity;
  uniform float uHeight;
  uniform float uWidth;
  uniform float uSway;
  // x, z, up
  attribute vec3 aBase;
  // radius, height, heat, depth
  attribute vec4 aShape;
  // lean, curl, surge, free
  attribute vec4 aForm;
  attribute float aSeed;
  varying vec3 vView;
  varying float vHeight;
  varying float vHeat;
  varying vec2 vPlace;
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
    float reach = uHeight * size;
    float along = position.y;
    vec2 base = aBase.xy;
    float lift = aBase.z;
    float swell = aForm.z * noise(0.0, 2, seed);
    float height = aShape.y * reach * (1.0 + swell);
    // What stretches gets thinner.
    float width = aShape.x * uWidth * mix(0.4, 1.0, size) * (1.0 - 0.4 * swell);

    if (aForm.w > 0.5) {
      // Every life starts at a new place inside the fire.
      float life = uFraction[3] + 0.5 + 0.5 * hash(0, seed);
      int turn = uCell[3] + int(floor(life));
      life = fract(life);
      float grown = smoothstep(0.0, 0.25, life) * (1.0 - smoothstep(0.45, 1.0, life));
      base.x += 0.16 * hash(turn, seed + 6);
      lift = reach * (0.3 + 0.12 * hash(turn, seed + 7) + 0.6 * life);
      height *= grown * (1.0 + 0.35 * hash(turn, seed + 8));
      width *= grown;
    }

    float y = lift + along * height;
    // Bulges climb the left and right edges independently, which keeps outlines uneven.
    float edge = mix(
      noise(y * ${CELLS_PER_METRE[1].toFixed(1)}, 1, seed + 1),
      noise(y * ${CELLS_PER_METRE[1].toFixed(1)}, 1, seed + 2),
      smoothstep(-0.5, 0.5, position.x)
    );
    vec2 side = position.xz * vec2(1.0, aShape.w) * width * (1.0 + 0.34 * edge);

    float bend = pow(along, 1.4);
    vec2 sway = vec2(
      0.78 * noise(y * ${CELLS_PER_METRE[0].toFixed(1)}, 0, seed + 3) + 0.22 * noise(y * ${CELLS_PER_METRE[1].toFixed(1)}, 1, seed + 4),
      0.5 * noise(y * ${CELLS_PER_METRE[0].toFixed(1)}, 0, seed + 5)
    );
    vec2 drift = sway * uSway * bend;
    drift.x += aForm.x * bend + aForm.y * along * sin(along * 5.0);
    // The further it leans, the harder it gets, so no tongue is drawn out into a spike.
    side += drift / (1.0 + 0.9 * length(drift)) * height;

    // Tongues lean toward the middle, so together they form one fire.
    base.x *= (1.0 - 0.25 * bend) * mix(0.7, 1.0, size);
    vec4 view = modelViewMatrix * vec4(base.x + side.x, y, base.y + side.y, 1.0);
    vView = view.xyz;
    vHeight = along;
    vHeat = aShape.z + 0.1 * noise(y * ${CELLS_PER_METRE[1].toFixed(1)}, 1, seed + 9);
    vPlace = vec2(base.x + side.x, y) / vec2(0.55, max(0.05, 0.95 * reach));
    // Approximate rounded surface; the small constant keeps the tip, where xz is 0, valid.
    vec2 outward = position.xz / (length(position.xz) + 0.001);
    vNormalSmooth = normalMatrix * vec3(outward.x, 0.25, outward.y);
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec4 uColors[4];
  uniform vec3 uBands;
  varying vec3 vView;
  varying float vHeight;
  varying float vHeat;
  varying vec2 vPlace;
  varying vec3 vNormalSmooth;

  void main() {
    vec3 normal = normalize(cross(dFdx(vView), dFdy(vView)));
    // Colours follow the rounded shape, so their edges curve; only the shading shows the facets.
    float facing = abs(dot(normalize(vNormalSmooth), normalize(vView)));
    // 1 along the middle of a tongue, falling evenly to 0 at its outline, so each colour
    // tapers to a point like a small flame of its own.
    float middle = 1.0 - sqrt(max(0.0, 1.0 - facing * facing));
    // The fire as a whole is hottest low in its middle, so tongues do not look like candles.
    float hearth = 1.0 - 0.9 * vPlace.x * vPlace.x - 0.9 * max(0.0, vPlace.y - 0.22);
    float heat = vHeat + 0.5 * hearth + 0.45 * middle + 0.35 * (1.0 - vHeight) - 0.2;

    vec4 color = heat > uBands.x ? uColors[0]
      : heat > uBands.y ? uColors[1]
      : heat > uBands.z ? uColors[2]
      : uColors[3];
    float light = 0.5 + 0.5 * dot(normal, normalize(vec3(-0.5, 0.6, 0.6)));
    gl_FragColor = vec4(color.rgb * mix(0.84, 1.0, light), color.a);
    #include <colorspace_fragment>
    // Flames shine: without the extra light, yellow over charred wood would look green.
    gl_FragColor.rgb *= min(vec3(1.0), color.a * vec3(1.55, 1.25, 1.1));
  }
`;

function createGeometry(seed: number): BufferGeometry {
  const random = createRandom(seed);
  const position: number[] = [];
  const base: number[] = [];
  const shape: number[] = [];
  const form: number[] = [];
  const seeds: number[] = [];
  const index: number[] = [];

  TONGUES.forEach((tongue, number) => {
    const { x, z, radius, height, heat = 0, depth = 1, belly = 0.24, free = false } = tongue;
    const { up = 0, foot = free ? 0 : 0.5, lean = 0, curl = 0, surge = 0 } = tongue;
    // Each is a stack of rings closed by a tip: enough to curve, few enough to see facets.
    const small = radius < 0.12;
    const rings = free ? 7 : small ? 11 : 16;
    const sides = free ? 6 : small ? 7 : 9;
    const first = position.length / 3;
    const turn = random() * Math.PI * 2;
    const vertex = (px: number, py: number, pz: number) => {
      position.push(px, py, pz);
      base.push(x, z, up);
      shape.push(radius, height, heat, depth);
      form.push(lean, curl, surge, free ? 1 : 0);
      seeds.push(seed * TONGUES.length + number);
    };

    for (let ring = 0; ring < rings; ring++) {
      const y = ring / rings;
      for (let side = 0; side < sides; side++) {
        // Half a side of twist per ring avoids straight vertical edges.
        const angle = turn + ((side + ring / 2) / sides) * Math.PI * 2;
        const rough = profile(y, belly, foot) * (0.95 + 0.1 * random());
        vertex(Math.sin(angle) * rough, y, Math.cos(angle) * rough);
      }
    }
    vertex(0, 1, 0);

    const tip = first + rings * sides;
    for (let ring = 0; ring < rings; ring++) {
      for (let side = 0; side < sides; side++) {
        const a = first + ring * sides + side;
        const b = first + ring * sides + ((side + 1) % sides);
        if (ring === rings - 1) index.push(a, b, tip);
        else index.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  });

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('aBase', new BufferAttribute(new Float32Array(base), 3));
  geometry.setAttribute('aShape', new BufferAttribute(new Float32Array(shape), 4));
  geometry.setAttribute('aForm', new BufferAttribute(new Float32Array(form), 4));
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

  const cell = new Int32Array(4);
  const fraction = new Float32Array(4);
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
        (hex, i) => {
          const { r, g, b } = new Color(hex);
          return new Vector4(r, g, b, OPACITY[i]);
        },
      ),
    },
  };

  const geometry = createGeometry(seed);
  const material = new ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
  });
  const flames = new Mesh(geometry, material);
  // The shader moves vertices, so three.js cannot know the real bounds.
  flames.frustumCulled = false;
  // After the glow behind them, before the embers in front.
  flames.renderOrder = 1;

  const glowTexture = createGlowTexture();
  const glowMaterial = new SpriteMaterial({
    map: glowTexture,
    color: palette.firelight,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const glow = new Sprite(glowMaterial);
  glow.position.set(0, 0.4, -0.4);

  const enclose = (enclosed: boolean) => {
    if (enclosed) glow.scale.set(1.6, 1.4, 1);
    else glow.scale.set(3.4, 2.8, 1);
  };
  enclose(false);

  // At the undersides of the logs, which lie on the grate.
  flames.position.y = 0.19;

  const root = new Group();
  root.add(glow, flames);

  // Flame clock in seconds; runs slower than real time when motion is reduced.
  let clock = 0;
  let lastTime = 0;

  const scroll = (layer: 0 | 1 | 2 | 3, cells: number) => {
    const whole = Math.floor(cells);
    cell[layer] = whole;
    fraction[layer] = cells - whole;
  };

  return {
    root,
    tuning,
    enclose,

    update(state, time, reducedMotion) {
      clock += (time - lastTime) * tuning.speed * (reducedMotion ? REDUCED_SPEED : 1);
      lastTime = time;
      // Moving backwards through the noise makes the pattern climb.
      scroll(0, -clock * SCROLL_SPEED * CELLS_PER_METRE[0]);
      scroll(1, -clock * SCROLL_SPEED * CELLS_PER_METRE[1]);
      scroll(2, clock * BREATH_RATE);
      scroll(3, clock * LICK_RATE);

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
