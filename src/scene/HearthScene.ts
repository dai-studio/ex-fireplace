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
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import { smoothNoise } from '../core/noise';
import { createRandom } from '../core/random';
import { palette } from '../palette';
import type { FireState } from '../types';
import { createBar, createFacets, createLog, createStone } from './facets';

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
/** The hearth stones reach this far into the room. */
const HEARTH_DEPTH = 0.44;
const BOARD = 0.24;
const BOARD_LENGTH = 2.4;
const SEAM = 0.014;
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

/**
 * Burn marks on the logs in the fire: charred black in the middle, with a ragged edge toward the
 * ends. Slightly above 1 where it takes nearly all light away.
 */
export function charMark(place: Vector3, seed: number): number {
  const { x, y, z } = place;
  const ragged =
    0.13 * smoothNoise(x * 9, seed + 16) + 0.12 * smoothNoise((y - z) * 16 + x * 3, seed + 17);
  const { smoothstep } = MathUtils;
  const charred = 1 - smoothstep(Math.abs(x) + ragged, 0.36, 0.45);
  // Paler, ashen patches where the char has burnt off.
  const ash = 0.22 * smoothstep(smoothNoise(x * 14 + y * 9, seed + 18), 0.35, 0.8);
  return charred * (1.08 - ash);
}

/**
 * The hearth floor: black where the coals lie, with ragged scorch marks that lick forward over
 * the tiles and fade before their front edge.
 */
export function scorchMark(place: Vector3, seed: number): number {
  const { x, z } = place;
  const { smoothstep } = MathUtils;
  const ragged = 0.07 * smoothNoise(x * 7 + z * 4, seed + 19);
  const bed = 1 - smoothstep(Math.hypot(x / 0.68, (z - 0.05) / 0.42) + ragged, 0.85, 1.2);
  // Longest in the middle; each lick reaches a different distance.
  const lick = smoothstep(smoothNoise(x * 10, seed + 20), -0.45, 0.45);
  const reach = 0.46 + (0.13 + 0.23 * lick) * (1 - smoothstep(Math.abs(x), 0.35, 0.9));
  const inside = 1 - smoothstep(Math.abs(x) + ragged, 0.62, 0.95);
  const scorched = (1 - smoothstep(z + 0.3 * ragged, reach - 0.07, reach + 0.05)) * inside;
  // A thinner haze of soot around the licks.
  const haze = 0.92 * (1 - smoothstep(z + ragged, 0.62, 0.84)) * inside;
  // Close to 1.1 takes all light away: the fire shines straight down here and hides anything less.
  return 1.07 * Math.max(bed, scorched, haze);
}

/** How hot a coal is, from 1 at the heart of the fire to 0 where it has gone out. */
export function coalHeat({ x, y, z }: Vector3): number {
  const distance = Math.hypot(x / 0.62, (y - 0.18) / 0.3, (z - 0.02) / 0.46);
  return 1 - MathUtils.smoothstep(distance, 0.15, 1.14);
}

interface Log {
  from: Vector3;
  to: Vector3;
  radius: number;
  taper: number;
}

const GRATE_TOP = 0.2;

/** Logs thrown on the grate: every seed tilts them differently, and half of them mirror the pile. */
export function stackLogs(random: () => number): Log[] {
  const near = (value: number, spread: number) => value + spread * (2 * random() - 1);
  const mirror = random() < 0.5 ? -1 : 1;
  const log = (
    from: readonly [number, number, number],
    to: readonly [number, number, number],
    radius: number,
    taper: number,
    tilt: number,
  ): Log => {
    const end = ([x, y, z]: readonly [number, number, number]) =>
      new Vector3(mirror * near(x, 0.05), near(y, tilt), near(z, 0.035));
    return { from: end(from), to: end(to), radius, taper };
  };
  return [
    // Two on the bars, askew.
    log([-0.58, 0.275, 0.12], [0.48, 0.295, 0.21], 0.085, 0.84, 0.015),
    log([0.6, 0.305, -0.24], [-0.46, 0.285, -0.12], 0.1, 0.8, 0.015),
    // One thrown across both.
    log([-0.42, 0.42, 0.19], [0.28, 0.47, -0.24], 0.072, 0.86, 0.03),
    // One propped up steeply, and a broken branch that sticks out of the pile.
    log([0.58, 0.39, 0.06], [0.06, 0.68, -0.12], 0.066, 0.78, 0.05),
    log([0.0, 0.45, 0.02], [-0.6, 0.6, -0.1], 0.044, 0.6, 0.06),
  ];
}

/** `shell` surrounds the light and casts no shadow, so it need not be drawn for the shadows. */
function buildRoom(random: () => number, seed: number, logs: Log[]) {
  const shell = createFacets(random);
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
  const scorch = (place: Vector3) => scorchMark(place, seed);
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
    shell.add(new PlaneGeometry(wallWidth, ROOM_TOP, 12, 8), {
      color: wallColor,
      matrix: at(side * (wallInner + wallWidth / 2), ROOM_TOP / 2, 0),
      rough: 0.022,
    });
  }
  shell.add(new PlaneGeometry(wallInner * 2 + 0.2, ROOM_TOP - OPENING_TOP - 0.15, 4, 5), {
    color: wallColor,
    matrix: at(0, (ROOM_TOP + OPENING_TOP + 0.15) / 2, -0.03),
    rough: 0.022,
  });
  // One flat floor: seams are dark strips between the boards. Real gaps this thin would shimmer
  // while the camera moves.
  const seam = dimmed(palette.mantelWood, 0.16);
  const lie = (x: number, z: number, width: number, depth: number, color: Color) =>
    shell.add(new PlaneGeometry(width, depth), {
      color,
      matrix: at(x + width / 2, 0, z + depth / 2, new Euler(-Math.PI / 2, 0, 0)),
    });
  // The hearth ends halfway across a board, never on a seam.
  const firstBoard = SURROUND_FRONT + HEARTH_DEPTH - 4.5 * BOARD;
  for (let z = firstBoard, row = 0; z < 5.4; z += BOARD, row++) {
    const left = -ROOM_HALF - (row % 3) * 0.8;
    lie(left, z, ROOM_HALF - left + BOARD_LENGTH, SEAM, seam);
    for (let x = left; x < ROOM_HALF; x += BOARD_LENGTH) {
      lie(x, z + SEAM, SEAM, BOARD - SEAM, seam);
      const wood = dimmed(palette.mantelWood, between(0.5, 0.68));
      lie(x + SEAM, z + SEAM, BOARD_LENGTH - SEAM, BOARD - SEAM, wood);
    }
  }
  for (const side of [-1, 1]) {
    shell.add(new BoxGeometry(ROOM_HALF - SURROUND_HALF, 0.16, 0.05, 8, 1, 1), {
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
  shell.add(new PlaneGeometry(2.2, 1.3), {
    color: joint,
    matrix: at(0, 0.6, FIREBOX_BACK - 0.03),
  });
  for (const side of [-1, 1]) {
    shell.add(new PlaneGeometry(-FIREBOX_BACK, 1.3), {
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
      shell.add(createStone(0.385, brickHeight - 0.015, 0.1, [4, 3, 1]), {
        color: soot.clone().lerp(stoneDark, between(0.35, 0.8)),
        matrix: at(x + 0.2, y, FIREBOX_BACK - 0.05),
        soot: smoke,
        rough: 0.008,
      });
    }
    for (const side of [-1, 1]) {
      for (let z = FIREBOX_BACK; z < 0; z += 0.3) {
        shell.add(createStone(0.1, brickHeight - 0.015, 0.285, [1, 3, 3]), {
          color: soot.clone().lerp(stoneDark, between(0.35, 0.8)),
          matrix: at(side * (OPENING_HALF + 0.05), y, z + 0.15),
          soot: smoke,
          rough: 0.008,
        });
      }
    }
  }
  shell.add(new BoxGeometry(OPENING_HALF * 2 + 0.1, 0.1, depth - 0.1), {
    color: mortar,
    matrix: at(0, OPENING_TOP + 0.07, FIREBOX_BACK + depth / 2 - 0.05),
  });

  // Hearth stones, under the fire and reaching into the room, on a bed of mortar.
  shell.add(new BoxGeometry(SURROUND_HALF * 2 + 0.18, 0.06, 0.39), {
    color: mortar,
    matrix: at(0, 0.004, SURROUND_FRONT + 0.215),
    soot: scorch,
  });
  for (let i = 0; i < 6; i++) {
    const width = (SURROUND_HALF * 2 + 0.24) / 6;
    shell.add(createStone(width - 0.015, 0.09, HEARTH_DEPTH, [6, 1, 7]), {
      color: stoneColor(),
      matrix: at(
        -SURROUND_HALF - 0.12 + (i + 0.5) * width,
        0.02,
        SURROUND_FRONT + HEARTH_DEPTH / 2,
      ),
      soot: scorch,
      rough: 0.007,
    });
  }
  shell.add(new BoxGeometry(OPENING_HALF * 2, 0.06, depth, 12, 1, 7), {
    color: soot,
    matrix: at(0, 0.01, FIREBOX_BACK + depth / 2),
    soot: scorch,
    rough: 0.006,
  });

  // Mantel beam on two brackets.
  facets.add(new BoxGeometry(SURROUND_HALF * 2 + 0.36, 0.13, 0.62, 9, 1, 2), {
    color: new Color(palette.mantelWood),
    matrix: at(0, SURROUND_TOP + 0.075, 0.31),
    rough: 0.012,
  });

  for (const { from, to, radius, taper } of logs) {
    facets.add(createLog(radius, from.distanceTo(to), 9, taper), {
      color: logColor,
      matrix: along(from, to),
      soot: (place) => charMark(place, seed),
      rough: 0.014,
    });
  }

  // Rustic iron grate: rails on splayed legs, and bars that turn up at the front.
  const iron = new Color(palette.iron);
  const rust = new Color(palette.rust);
  const bar = (from: Vector3, to: Vector3, radius: number) =>
    facets.add(createBar(radius, from.distanceTo(to)), {
      color: iron.clone().lerp(rust, 0.5 * random() ** 2),
      matrix: along(from, to),
      rough: 0.004,
    });
  const railY = GRATE_TOP - 0.03;
  for (const z of [-0.24, 0.24]) {
    bar(new Vector3(-0.62, railY, z), new Vector3(0.62, railY + between(-0.01, 0.01), z), 0.026);
    for (const side of [-1, 1]) {
      bar(
        new Vector3(side * 0.52, railY, z),
        new Vector3(side * between(0.55, 0.59), 0.03, z * 1.2),
        0.026,
      );
    }
  }
  for (let i = 0; i < 7; i++) {
    const x = -0.51 + i * 0.17 + between(-0.012, 0.012);
    const front = new Vector3(x, GRATE_TOP, 0.31);
    bar(new Vector3(x, GRATE_TOP, -0.32), front, 0.019);
    bar(front, new Vector3(x + between(-0.02, 0.02), between(0.33, 0.38), 0.36), 0.019);
  }

  // Log pile beside the hearth, cut ends toward the room.
  const pileRadius = 0.125;
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 3 - row; i++) {
      const x = 1.62 + (i + row / 2) * pileRadius * 2.04;
      const y = pileRadius + row * pileRadius * 1.76;
      const front = 0.62 + between(-0.05, 0.05);
      facets.add(createLog(pileRadius * between(0.92, 1), 0.55, 2), {
        color: logColor,
        matrix: along(new Vector3(x, y, front), new Vector3(x + between(-0.01, 0.01), y, 0.07)),
        rough: 0.008,
      });
    }
  }

  return { shell: shell.build(), solid: facets.build() };
}

function buildCoals(random: () => number, logs: Log[]) {
  const facets = createFacets(random);
  const between = (min: number, max: number) => min + (max - min) * random();
  const hot = new Color(palette.flameInner);
  const warm = new Color(palette.flameOuter);
  const cool = dimmed(palette.logBark, 0.6);
  const dull = dimmed(palette.flameOuter, 0.3);
  const dead = dimmed(palette.stoneDark, 0.06);
  // Black, dull red, orange, then yellow. No two neighbours are equally hot.
  const glow = (place: Vector3) => {
    const heat = MathUtils.clamp(coalHeat(place) + between(-0.13, 0.13), 0, 1);
    if (heat < 0.3) return dead.clone().lerp(dull, heat / 0.3);
    if (heat < 0.55) return dull.clone().lerp(warm, (heat - 0.3) / 0.25);
    return warm.clone().lerp(hot, (heat - 0.55) / 0.45);
  };
  const coal = (place: Vector3, size: number) =>
    facets.add(new IcosahedronGeometry(size, 0), {
      color: glow(place),
      matrix: at(place.x, place.y, place.z, new Euler(random() * 3, random() * 3, 0)),
      rough: size * 0.18,
    });

  // The pile under the grate.
  for (let i = 0; i < 155; i++) {
    const angle = random() * Math.PI * 2;
    const reach = Math.sqrt(random());
    const place = new Vector3(
      Math.cos(angle) * reach * 0.6,
      0.05 + (1 - reach ** 3) * 0.1,
      0.05 + Math.sin(angle) * reach * 0.35,
    );
    coal(place, between(0.03, 0.055));
  }
  // Some still lie on the bars, between the logs.
  for (let i = 0; i < 14; i++) {
    coal(
      new Vector3(between(-0.42, 0.42), GRATE_TOP + 0.03, between(-0.05, 0.1)),
      between(0.022, 0.038),
    );
  }
  // A few have rolled out in front.
  for (let i = 0; i < 16; i++) {
    coal(new Vector3(between(-0.5, 0.5), 0.06, between(0.43, 0.5)), between(0.022, 0.042));
  }
  // Glowing cracks in the charred parts of the logs, on the side toward the room.
  for (const { from, to, radius } of logs) {
    const direction = new Vector3().subVectors(to, from).normalize();
    const up = new Vector3(0, 0, 1).cross(direction).normalize();
    const front = new Vector3().crossVectors(direction, up).normalize();
    if (front.z < 0) front.negate();
    for (let i = 0; i < 7; i++) {
      const place = new Vector3().lerpVectors(from, to, between(0.2, 0.8));
      const around = between(-0.9, 0.9);
      const out = new Vector3()
        .addScaledVector(front, Math.cos(around))
        .addScaledVector(up, Math.sin(around));
      place.addScaledVector(out, radius * 0.9);
      // Along the grain, flat on the bark.
      const across = new Vector3().crossVectors(out, direction);
      const turn = new Quaternion().setFromRotationMatrix(
        new Matrix4().makeBasis(direction, across, out),
      );
      facets.add(new OctahedronGeometry(1, 0), {
        color: warm.clone().lerp(random() < 0.35 ? hot : cool, between(0.1, 0.5)),
        matrix: new Matrix4().compose(
          place,
          turn,
          new Vector3(between(0.025, 0.06), between(0.003, 0.006), 0.004),
        ),
      });
    }
  }
  return facets.build();
}

export function createHearthScene(seed: number): HearthScene {
  const random = createRandom(seed);

  const logs = stackLogs(random);
  const { shell, solid } = buildRoom(random, seed, logs);
  const roomMaterial = new MeshLambertMaterial({ vertexColors: true });
  const walls = new Mesh(shell, roomMaterial);
  walls.receiveShadow = true;
  const room = new Mesh(solid, roomMaterial);
  room.castShadow = true;
  room.receiveShadow = true;

  const coalGeometry = buildCoals(random, logs);
  const coalMaterial = new MeshBasicMaterial({ vertexColors: true });
  const coals = new Mesh(coalGeometry, coalMaterial);

  const root = new Group();
  root.add(walls, room, coals);

  return {
    root,

    update(state, time, reducedMotion) {
      const pulse = reducedMotion ? 0 : Math.sin((time / COAL_PULSE_SECONDS) * Math.PI * 2);
      coalMaterial.color.setScalar(0.62 + 0.3 * state.intensity + 0.08 * pulse);
    },

    dispose() {
      shell.dispose();
      solid.dispose();
      roomMaterial.dispose();
      coalGeometry.dispose();
      coalMaterial.dispose();
    },
  };
}
