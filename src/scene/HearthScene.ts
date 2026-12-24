import {
  BoxGeometry,
  Color,
  Euler,
  Group,
  IcosahedronGeometry,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import { smoothNoise } from '../core/noise';
import { createRandom } from '../core/random';
import { palette } from '../palette';
import type { FireState } from '../types';
import { createFacets, createLog, createStone } from './facets';

export interface HearthScene {
  readonly root: Group;
  update(state: Readonly<FireState>, time: number, reducedMotion: boolean): void;
  dispose(): void;
}

// The hearth opening: 1.6 m wide and 1.1 m high. The surround stands out from the wall at z = 0.
const OPENING_HALF = 0.8;
const OPENING_TOP = 1.1;
const SURROUND_HALF = 1.28;
const SURROUND_FRONT = 0.42;
const SURROUND_TOP = 1.42;
const FIREBOX_BACK = -0.55;
const ROOM_HALF = 6.5;
const ROOM_TOP = 4.2;
const COAL_PULSE_SECONDS = 5;

const upright = new Quaternion();
const one = new Vector3(1, 1, 1);

function at(x: number, y: number, z: number, turn?: Euler): Matrix4 {
  const rotation = turn ? new Quaternion().setFromEuler(turn) : upright;
  return new Matrix4().compose(new Vector3(x, y, z), rotation, one);
}

/** Places a piece built along the y axis so that it runs from one point to another. */
function along(from: Vector3, to: Vector3): Matrix4 {
  const direction = new Vector3().subVectors(to, from).normalize();
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction);
  return new Matrix4().compose(new Vector3().lerpVectors(from, to, 0.5), rotation, one);
}

const dimmed = (hex: string, amount: number) => new Color(hex).multiplyScalar(amount);

/**
 * Smoke stains: a plume that rises behind the fire and spreads out under the roof,
 * and soot that creeps down the side walls, thickest at the back.
 */
export function smokeStain(place: Vector3, seed: number): number {
  const { x, y, z } = place;
  const { smoothstep } = MathUtils;
  if (z < FIREBOX_BACK + 0.03) {
    const ragged = 0.16 * smoothNoise(y * 6, seed + (x < 0 ? 11 : 12));
    const halfWidth = 0.4 + 0.4 * smoothstep(y, 0.45, OPENING_TOP) + ragged;
    const plume = 1 - smoothstep(Math.abs(x), halfWidth - 0.1, halfWidth + 0.05);
    const roof = smoothstep(y + 0.16 * smoothNoise(x * 6, seed + 13), 0.82, 1.02);
    return Math.max(plume * (0.6 + 0.4 * smoothstep(y, 0.3, 0.9)), roof);
  }
  const back = 1 - smoothstep(z, FIREBOX_BACK, SURROUND_FRONT);
  const edge = 0.95 - 0.65 * back + 0.14 * smoothNoise(z * 8, seed + (x < 0 ? 14 : 15));
  return smoothstep(y, edge - 0.08, edge + 0.14) * (0.35 + 0.65 * back);
}

function buildRoom(random: () => number, seed: number) {
  const facets = createFacets(random);
  const between = (min: number, max: number) => min + (max - min) * random();

  const stoneLight = new Color(palette.stoneLight);
  const stoneDark = new Color(palette.stoneDark);
  const stoneColor = () => new Color().lerpColors(stoneDark, stoneLight, random());
  const soot = dimmed(palette.stoneDark, 0.55);
  const mortar = dimmed(palette.stoneDark, 0.45);
  const bark = new Color(palette.logBark);
  const cut = new Color(palette.logEnd);
  const smoke = (place: Vector3) => smokeStain(place, seed);
  // Only the faces of the pillars that look into the hearth.
  const smokeInside = (place: Vector3) =>
    Math.abs(place.x) < OPENING_HALF + 0.05 ? smoke(place) : 0;
  const logColor = (normal: Vector3) => (Math.abs(normal.y) > 0.9 ? cut : bark);

  // Wall and floor.
  // Three wall panels leave the hearth opening free; their inner edges hide behind the surround.
  const wallColor = new Color(palette.wall);
  const wallInner = OPENING_HALF + 0.2;
  const wallWidth = ROOM_HALF - wallInner;
  for (const side of [-1, 1]) {
    facets.add(new PlaneGeometry(wallWidth, ROOM_TOP, 12, 8), {
      color: wallColor,
      matrix: at(side * (wallInner + wallWidth / 2), ROOM_TOP / 2, 0),
      rough: 0.022,
    });
  }
  facets.add(new PlaneGeometry(wallInner * 2 + 0.2, ROOM_TOP - OPENING_TOP - 0.15, 4, 5), {
    color: wallColor,
    matrix: at(0, (ROOM_TOP + OPENING_TOP + 0.15) / 2, -0.03),
    rough: 0.022,
  });
  for (let z = -0.1, row = 0; z < 5.4; z += 0.24, row++) {
    for (let x = -ROOM_HALF - (row % 3) * 0.8; x < ROOM_HALF; x += 2.4) {
      facets.add(new BoxGeometry(2.385, 0.06, 0.23), {
        color: dimmed(palette.mantelWood, between(0.5, 0.68)),
        matrix: at(x + 1.2, -0.03, z + 0.12),
        rough: 0.004,
      });
    }
  }
  for (const side of [-1, 1]) {
    facets.add(new BoxGeometry(ROOM_HALF - SURROUND_HALF, 0.16, 0.05, 8, 1, 1), {
      color: dimmed(palette.mantelWood, 0.7),
      matrix: at((side * (ROOM_HALF + SURROUND_HALF)) / 2, 0.08, 0.025),
      rough: 0.004,
    });
  }

  // Surround: mortar behind, then stones in uneven courses.
  const pillar = SURROUND_HALF - OPENING_HALF;
  for (const side of [-1, 1]) {
    const middle = side * (OPENING_HALF + pillar / 2);
    facets.add(new BoxGeometry(pillar - 0.04, SURROUND_TOP, SURROUND_FRONT - 0.05), {
      color: mortar,
      matrix: at(middle, SURROUND_TOP / 2, (SURROUND_FRONT - 0.05) / 2),
    });
    const courses = 5;
    const height = OPENING_TOP / courses;
    for (let course = 0; course < courses; course++) {
      const y = (course + 0.5) * height;
      const split = (course + (side > 0 ? 1 : 0)) % 2 === 0 ? between(0.4, 0.6) : 1;
      let left = middle - pillar / 2;
      for (const share of split === 1 ? [1] : [split, 1 - split]) {
        const width = pillar * share;
        facets.add(createStone(width - 0.015, height - 0.015, SURROUND_FRONT), {
          color: stoneColor(),
          matrix: at(left + width / 2, y, SURROUND_FRONT / 2 + between(0, 0.03)),
          soot: smokeInside,
          rough: 0.012,
        });
        left += width;
      }
    }
  }
  facets.add(new BoxGeometry(SURROUND_HALF * 2 - 0.04, 0.27, SURROUND_FRONT - 0.05), {
    color: mortar,
    matrix: at(0, OPENING_TOP + 0.185, (SURROUND_FRONT - 0.05) / 2),
  });
  const wedges = 7;
  for (let i = 0; i < wedges; i++) {
    const width = (SURROUND_HALF * 2) / wedges;
    const keystone = i === (wedges - 1) / 2;
    facets.add(createStone(width - 0.015, keystone ? 0.35 : 0.3, SURROUND_FRONT), {
      color: keystone ? stoneLight : stoneColor(),
      matrix: at(
        -SURROUND_HALF + (i + 0.5) * width,
        OPENING_TOP + (keystone ? 0.155 : 0.165),
        SURROUND_FRONT / 2 + (keystone ? 0.045 : between(0, 0.025)),
      ),
      rough: 0.012,
    });
  }

  // Firebox: sooty bricks at the back and sides, and a dark roof.
  const depth = SURROUND_FRONT - FIREBOX_BACK;
  const brickHeight = 0.2;
  // Dark mortar shows between the bricks.
  const joint = dimmed(palette.stoneDark, 0.12);
  facets.add(new PlaneGeometry(2.2, 1.3), {
    color: joint,
    matrix: at(0, 0.6, FIREBOX_BACK - 0.03),
  });
  for (const side of [-1, 1]) {
    facets.add(new PlaneGeometry(-FIREBOX_BACK, 1.3), {
      color: joint,
      matrix: at(
        side * (OPENING_HALF + 0.03),
        0.6,
        FIREBOX_BACK / 2,
        new Euler(0, (-side * Math.PI) / 2, 0),
      ),
    });
  }
  for (let row = 0; row < 6; row++) {
    const y = (row + 0.5) * brickHeight;
    for (let x = -1.1 + (row % 2) * 0.2; x < 1; x += 0.4) {
      facets.add(createStone(0.385, brickHeight - 0.015, 0.1, [4, 3, 1]), {
        color: soot.clone().lerp(stoneDark, between(0.35, 0.8)),
        matrix: at(x + 0.2, y, FIREBOX_BACK - 0.05),
        soot: smoke,
        rough: 0.008,
      });
    }
    for (const side of [-1, 1]) {
      for (let z = FIREBOX_BACK; z < 0; z += 0.3) {
        facets.add(createStone(0.1, brickHeight - 0.015, 0.285, [1, 3, 3]), {
          color: soot.clone().lerp(stoneDark, between(0.35, 0.8)),
          matrix: at(side * (OPENING_HALF + 0.05), y, z + 0.15),
          soot: smoke,
          rough: 0.008,
        });
      }
    }
  }
  facets.add(new BoxGeometry(OPENING_HALF * 2 + 0.1, 0.1, depth - 0.1), {
    color: mortar,
    matrix: at(0, OPENING_TOP + 0.07, FIREBOX_BACK + depth / 2 - 0.05),
  });

  // Hearth stones, under the fire and reaching into the room.
  for (let i = 0; i < 6; i++) {
    const width = (SURROUND_HALF * 2 + 0.24) / 6;
    facets.add(createStone(width - 0.015, 0.09, 0.44), {
      color: stoneColor(),
      matrix: at(-SURROUND_HALF - 0.12 + (i + 0.5) * width, 0.02, SURROUND_FRONT + 0.22),
      rough: 0.01,
    });
  }
  facets.add(new BoxGeometry(OPENING_HALF * 2, 0.06, depth, 6, 1, 3), {
    color: soot,
    matrix: at(0, 0.01, FIREBOX_BACK + depth / 2),
    rough: 0.006,
  });

  // Mantel beam on two brackets.
  facets.add(new BoxGeometry(SURROUND_HALF * 2 + 0.36, 0.13, 0.62, 9, 1, 2), {
    color: new Color(palette.mantelWood),
    matrix: at(0, SURROUND_TOP + 0.075, 0.31),
    rough: 0.012,
  });

  // Burning logs: one across the front, one behind, two leaning into the flames.
  const burning = [
    [new Vector3(-0.6, 0.11, 0.3), new Vector3(0.55, 0.13, 0.36), 0.085],
    [new Vector3(-0.55, 0.11, -0.12), new Vector3(0.6, 0.12, -0.05), 0.09],
    [new Vector3(-0.66, 0.13, 0.12), new Vector3(-0.05, 0.42, -0.02), 0.07],
    [new Vector3(0.68, 0.14, 0.16), new Vector3(0.1, 0.4, -0.08), 0.075],
  ] as const;
  for (const [from, to, radius] of burning) {
    facets.add(createLog(radius, from.distanceTo(to)), {
      color: logColor,
      matrix: along(from, to),
      rough: 0.01,
    });
  }

  // Log pile beside the hearth, cut ends toward the room.
  const pileRadius = 0.125;
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 3 - row; i++) {
      const x = 1.62 + (i + row / 2) * pileRadius * 2.04;
      const y = pileRadius + row * pileRadius * 1.76;
      const front = 0.62 + between(-0.05, 0.05);
      facets.add(createLog(pileRadius * between(0.92, 1), 0.55), {
        color: logColor,
        matrix: along(new Vector3(x, y, front), new Vector3(x + between(-0.01, 0.01), y, 0.07)),
        rough: 0.008,
      });
    }
  }

  return facets.build();
}

function buildCoals(random: () => number) {
  const facets = createFacets(random);
  const between = (min: number, max: number) => min + (max - min) * random();
  const hot = new Color(palette.flameInner);
  const warm = new Color(palette.flameOuter);
  const cool = dimmed(palette.logBark, 0.6);
  for (let i = 0; i < 90; i++) {
    const angle = random() * Math.PI * 2;
    const reach = Math.sqrt(random());
    const x = Math.cos(angle) * reach * 0.66;
    const z = 0.06 + Math.sin(angle) * reach * 0.34;
    const size = between(0.035, 0.062);
    // Hottest in the middle, crusted at the rim.
    const heat = 1 - reach + between(-0.25, 0.25);
    const color =
      heat > 0.45
        ? warm.clone().lerp(hot, heat - 0.3)
        : cool.clone().lerp(warm, Math.max(0, heat * 2));
    facets.add(new IcosahedronGeometry(size, 0), {
      color,
      matrix: at(x, 0.05 + (1 - reach) * 0.2, z, new Euler(random() * 3, random() * 3, 0)),
      rough: size * 0.18,
    });
  }
  // A few have rolled out in front of the logs.
  for (let i = 0; i < 16; i++) {
    const size = between(0.022, 0.042);
    facets.add(new IcosahedronGeometry(size, 0), {
      color: warm.clone().lerp(random() < 0.6 ? hot : cool, between(0.1, 0.6)),
      matrix: at(between(-0.5, 0.5), 0.06, between(0.43, 0.5), new Euler(random() * 3, 0, 0)),
      rough: size * 0.18,
    });
  }
  return facets.build();
}

export function createHearthScene(seed: number): HearthScene {
  const random = createRandom(seed);

  const roomGeometry = buildRoom(random, seed);
  const roomMaterial = new MeshLambertMaterial({ vertexColors: true });
  const room = new Mesh(roomGeometry, roomMaterial);
  room.castShadow = true;
  room.receiveShadow = true;

  const coalGeometry = buildCoals(random);
  const coalMaterial = new MeshBasicMaterial({ vertexColors: true });
  const coals = new Mesh(coalGeometry, coalMaterial);

  const root = new Group();
  root.add(room, coals);

  return {
    root,

    update(state, time, reducedMotion) {
      const pulse = reducedMotion ? 0 : Math.sin((time / COAL_PULSE_SECONDS) * Math.PI * 2);
      coalMaterial.color.setScalar(0.62 + 0.3 * state.intensity + 0.08 * pulse);
    },

    dispose() {
      roomGeometry.dispose();
      roomMaterial.dispose();
      coalGeometry.dispose();
      coalMaterial.dispose();
    },
  };
}
