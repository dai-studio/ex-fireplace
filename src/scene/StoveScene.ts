import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Path,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three';
import { createRandom } from '../core/random';
import { palette } from '../palette';
import { createBar, createFacets, createStone } from './facets';
import { scorchMark, smokeStain } from './HearthScene';
import { along, at, BOARD, dimmed, layFloor, ROOM_HALF, ROOM_TOP, stackPile } from './room';

/** A cast-iron stove in a room of its own, built around the fire of the fireplace. */
export interface StoveScene {
  readonly root: Group;
  dispose(): void;
}

// The fire keeps its place, so the stove stands on a floor below that of the fireplace.
const FLOOR = -0.36;
const WALL = -1.1;
const PAD_FRONT = 0.98;
const PAD_HALF = 1.3;
const BODY_HALF = 0.93;
const BODY_BOTTOM = -0.09;
const BODY_TOP = 1.17;
const BODY_BACK = -0.66;
const BODY_FRONT = 0.56;
const DOOR_WIDTH = 0.74;
const DOOR_HEIGHT = 1.06;
const DOOR_FRAME = 0.06;

/** One door, hinged at x = 0; the pair forms an arch. */
function doorShape(): Shape {
  const inner = DOOR_WIDTH - DOOR_FRAME * 0.75;
  const pane = new Path();
  pane.moveTo(DOOR_FRAME, DOOR_FRAME);
  pane.lineTo(inner, DOOR_FRAME);
  pane.lineTo(inner, DOOR_HEIGHT - DOOR_FRAME);
  pane.quadraticCurveTo(DOOR_FRAME * 2.2, DOOR_HEIGHT - DOOR_FRAME, DOOR_FRAME, 0.68);
  pane.closePath();
  const shape = new Shape();
  shape.moveTo(0, 0);
  shape.lineTo(DOOR_WIDTH - 0.004, 0);
  shape.lineTo(DOOR_WIDTH - 0.004, DOOR_HEIGHT);
  shape.lineTo(0, DOOR_HEIGHT);
  shape.closePath();
  shape.holes.push(pane);
  return shape;
}

/** `shell` casts no shadow; `solid` stands between the fire and the room, and does. */
function build(random: () => number, seed: number) {
  const shell = createFacets(random);
  const solid = createFacets(random);
  const between = (min: number, max: number) => min + (max - min) * random();

  const iron = new Color(palette.iron).multiplyScalar(2.1);
  const ironLight = iron.clone().multiplyScalar(1.35);
  const ironDark = iron.clone().multiplyScalar(0.7);
  const brass = dimmed(palette.logEnd, 0.95);
  const copper = new Color(palette.logEnd).lerp(new Color(palette.flameOuter), 0.35);
  const stoneLight = new Color(palette.stoneLight);
  const stoneDark = new Color(palette.stoneDark);
  const mortar = dimmed(palette.stoneDark, 0.45);
  const soot = dimmed(palette.stoneDark, 0.55);

  const box = (
    into: typeof shell,
    [width, height, depth]: readonly [number, number, number],
    [x, y, z]: readonly [number, number, number],
    color: Color,
    rough = 0.003,
  ) => into.add(new BoxGeometry(width, height, depth), { color, matrix: at(x, y, z), rough });
  const place = (
    into: typeof shell,
    geometry: BufferGeometry,
    [x, y, z]: readonly [number, number, number],
    color: Color,
    turn?: Euler,
  ) => into.add(geometry, { color, matrix: at(x, y, z, turn) });
  const rod = (into: typeof shell, from: Vector3, to: Vector3, radius: number, color: Color) =>
    into.add(createBar(radius, from.distanceTo(to)), { color, matrix: along(from, to) });

  // Room.
  const wall = ROOM_TOP - FLOOR;
  shell.add(new PlaneGeometry(ROOM_HALF * 2, wall, 26, 9), {
    color: new Color(palette.wall),
    matrix: at(0, FLOOR + wall / 2, WALL),
    rough: 0.022,
  });
  box(
    shell,
    [ROOM_HALF * 2, 0.16, 0.05],
    [0, FLOOR + 0.08, WALL + 0.025],
    dimmed(palette.mantelWood, 0.7),
  );
  // The stone slab ends halfway across a board, never on a seam.
  layFloor(shell, random, PAD_FRONT - 8.5 * BOARD, FLOOR);
  stackPile(solid, random, 1.62, FLOOR, 0.3);

  // Stone slab under the stove, on a bed of mortar.
  const padBack = WALL + 0.12;
  const padDepth = PAD_FRONT - padBack;
  box(
    shell,
    [PAD_HALF * 2 - 0.06, 0.05, padDepth - 0.06],
    [0, FLOOR + 0.02, padBack + padDepth / 2],
    mortar,
  );
  for (let row = 0; row < 3; row++) {
    const depth = padDepth / 3;
    // Uneven rows, like a dry wall.
    const cuts = row % 2 === 0 ? [0, 0.27, 0.52, 0.78, 1] : [0, 0.16, 0.4, 0.63, 0.86, 1];
    for (let i = 1; i < cuts.length; i++) {
      const from = (cuts[i - 1] ?? 0) * PAD_HALF * 2 - PAD_HALF;
      const width = (cuts[i] ?? 1) * PAD_HALF * 2 - PAD_HALF - from;
      shell.add(createStone(width - 0.015, 0.09, depth - 0.015, [3, 1, 3]), {
        color: new Color().lerpColors(stoneDark, stoneLight, random()),
        matrix: at(from + width / 2, FLOOR + 0.025, padBack + (row + 0.5) * depth),
        rough: 0.006,
      });
    }
  }

  // Firebox, lined with sooty bricks.
  const smoke = (corner: Vector3) => smokeStain(corner, seed);
  const depth = BODY_FRONT - BODY_BACK;
  const middle = (BODY_FRONT + BODY_BACK) / 2;
  const brick = () => soot.clone().lerp(stoneDark, between(0.35, 0.8));
  for (let row = 0; row < 6; row++) {
    const y = 0.1 + row * 0.2;
    for (let i = 0; i < 5; i++) {
      const width = 0.42;
      const x = -0.84 + i * width + (row % 2) * -0.16;
      const left = Math.max(x, -0.87);
      const right = Math.min(x + width, 0.87);
      if (right - left < 0.05) continue;
      shell.add(createStone(right - left - 0.014, 0.186, 0.05, [3, 2, 1]), {
        color: brick(),
        matrix: at((left + right) / 2, y, -0.59),
        soot: smoke,
        rough: 0.005,
      });
    }
    for (const side of [-1, 1]) {
      for (let z = -0.57; z < 0.4; z += 0.36) {
        shell.add(createStone(0.05, 0.186, 0.346, [1, 2, 2]), {
          color: brick(),
          matrix: at(side * 0.85, y, z + 0.18),
          soot: smoke,
          rough: 0.005,
        });
      }
    }
  }
  shell.add(new BoxGeometry(1.72, 0.06, depth - 0.06, 12, 1, 7), {
    color: soot,
    matrix: at(0, 0.01, middle),
    soot: (corner) => scorchMark(corner, seed),
    rough: 0.004,
  });

  // Cast-iron body.
  const bodyHeight = BODY_TOP - BODY_BOTTOM;
  const bodyMiddle = (BODY_TOP + BODY_BOTTOM) / 2;
  for (const side of [-1, 1]) {
    box(solid, [0.05, bodyHeight, depth], [side * (BODY_HALF - 0.025), bodyMiddle, middle], iron);
    // A raised panel on each side.
    box(
      shell,
      [0.03, bodyHeight * 0.66, depth * 0.72],
      [side * (BODY_HALF + 0.01), bodyMiddle, middle],
      ironLight,
    );
    // Posts beside the doors, with a moulding.
    const post = BODY_HALF - DOOR_WIDTH;
    const x = side * (DOOR_WIDTH + post / 2);
    box(solid, [post, bodyHeight, 0.05], [x, bodyMiddle, BODY_FRONT - 0.025], iron);
    box(shell, [post * 0.5, bodyHeight * 0.74, 0.03], [x, bodyMiddle, BODY_FRONT], ironLight);
  }
  box(solid, [BODY_HALF * 2, bodyHeight, 0.04], [0, bodyMiddle, BODY_BACK + 0.02], ironDark);
  box(solid, [BODY_HALF * 2, 0.06, depth], [0, BODY_BOTTOM + 0.03, middle], ironDark);
  box(solid, [BODY_HALF * 2 - 0.1, 0.05, depth - 0.02], [0, BODY_TOP - 0.02, middle], ironDark);
  box(solid, [DOOR_WIDTH * 2, 0.09, 0.05], [0, BODY_BOTTOM + 0.045, BODY_FRONT - 0.025], iron);
  box(
    solid,
    [DOOR_WIDTH * 2, BODY_TOP - DOOR_HEIGHT + 0.02, 0.05],
    [0, (BODY_TOP + DOOR_HEIGHT - 0.02) / 2, BODY_FRONT - 0.025],
    iron,
  );
  // The top: a moulding under an overhanging plate.
  box(shell, [BODY_HALF * 2 + 0.07, 0.05, depth + 0.07], [0, BODY_TOP + 0.02, middle], ironDark);
  box(shell, [BODY_HALF * 2 + 0.2, 0.05, depth + 0.2], [0, BODY_TOP + 0.07, middle], ironLight);
  const top = BODY_TOP + 0.095;

  // Double doors with an arched window, hinges and a brass latch.
  for (const side of [-1, 1]) {
    const door = new ExtrudeGeometry(doorShape(), {
      depth: 0.045,
      bevelEnabled: false,
      curveSegments: 7,
    });
    // Hinged on the left; the right door is the same one turned around.
    if (side > 0) door.rotateY(Math.PI).translate(0, 0, 0.045);
    solid.add(door, { color: ironLight, matrix: at(side * DOOR_WIDTH, 0, BODY_FRONT) });
    for (const y of [0.2, 0.84]) {
      place(
        shell,
        new CylinderGeometry(0.024, 0.024, 0.12, 7),
        [side * (DOOR_WIDTH + 0.01), y, BODY_FRONT + 0.045],
        ironDark,
      );
    }
  }
  // A strip covers the slit between the doors.
  box(solid, [0.026, DOOR_HEIGHT, 0.02], [0, DOOR_HEIGHT / 2, BODY_FRONT + 0.045], ironLight, 0);
  const latch = BODY_FRONT + 0.05;
  place(
    shell,
    new CylinderGeometry(0.034, 0.034, 0.03, 9),
    [0.022, 0.5, latch],
    brass,
    new Euler(Math.PI / 2, 0, 0),
  );
  rod(shell, new Vector3(0.022, 0.5, latch), new Vector3(0.022, 0.5, latch + 0.07), 0.013, brass);
  rod(
    shell,
    new Vector3(0.022, 0.52, latch + 0.07),
    new Vector3(0.05, 0.36, latch + 0.08),
    0.019,
    brass,
  );

  // Ash lip, and the ash drawer between the legs.
  box(solid, [1.3, 0.035, 0.24], [0, BODY_BOTTOM + 0.03, BODY_FRONT + 0.12], ironLight);
  box(solid, [1.02, 0.13, 0.8], [0, BODY_BOTTOM - 0.065, 0.12], ironDark);
  box(shell, [0.94, 0.09, 0.03], [0, BODY_BOTTOM - 0.065, 0.53], ironLight);
  place(shell, new IcosahedronGeometry(0.026, 0), [0, BODY_BOTTOM - 0.065, 0.57], brass);

  // Bowed legs on small feet.
  for (const side of [-1, 1]) {
    for (const [z, out] of [
      [BODY_FRONT - 0.09, 1],
      [BODY_BACK + 0.09, -1],
    ] as const) {
      const hip = new Vector3(side * 0.8, BODY_BOTTOM + 0.01, z);
      const knee = new Vector3(side * 0.9, BODY_BOTTOM - 0.09, z + out * 0.05);
      const ankle = new Vector3(side * 0.87, FLOOR + 0.09, z + out * 0.03);
      rod(solid, hip, knee, 0.06, iron);
      rod(solid, ankle, knee, 0.05, iron);
      place(solid, new IcosahedronGeometry(0.055, 0), [knee.x, knee.y, knee.z], ironLight);
      place(
        solid,
        new CylinderGeometry(0.05, 0.075, 0.05, 7),
        [ankle.x, FLOOR + 0.085, ankle.z],
        iron,
      );
    }
  }

  // Flue pipe with a collar, joints and a damper.
  const flue = -0.2;
  const pipe = (radius: number, from: number, to: number, color: Color) =>
    place(
      shell,
      new CylinderGeometry(radius, radius, to - from, 12, 1),
      [0, (from + to) / 2, flue],
      color,
    );
  place(shell, new CylinderGeometry(0.17, 0.22, 0.06, 12), [0, top + 0.03, flue], ironLight);
  pipe(0.135, top, ROOM_TOP, iron);
  pipe(0.148, 1.62, 1.66, ironLight);
  pipe(0.148, 2.5, 2.54, ironLight);
  rod(
    shell,
    new Vector3(0.1, 1.46, flue + 0.06),
    new Vector3(0.21, 1.46, flue + 0.12),
    0.01,
    brass,
  );
  place(shell, new IcosahedronGeometry(0.026, 0), [0.22, 1.46, flue + 0.125], brass);

  // A copper kettle keeps warm on top.
  const kettle = new Vector3(-0.56, top, 0.12);
  const on = (x: number, y: number, z = 0) => new Vector3(kettle.x + x, kettle.y + y, kettle.z + z);
  const lay = (geometry: BufferGeometry, y: number, color: Color) =>
    place(shell, geometry, [kettle.x, kettle.y + y, kettle.z], color);
  lay(new CylinderGeometry(0.135, 0.15, 0.1, 10), 0.05, copper);
  lay(new CylinderGeometry(0.075, 0.135, 0.06, 10), 0.13, copper);
  lay(new ConeGeometry(0.075, 0.03, 10), 0.175, brass);
  lay(new IcosahedronGeometry(0.02, 0), 0.2, ironDark);
  rod(shell, on(0.11, 0.05), on(0.23, 0.15), 0.025, copper);
  const grip = [on(-0.1, 0.13), on(-0.09, 0.24), on(0, 0.285), on(0.09, 0.24), on(0.1, 0.13)];
  for (let i = 1; i < grip.length; i++) {
    const [from, to] = [grip[i - 1], grip[i]];
    if (from && to) rod(shell, from, to, 0.012, ironDark);
  }

  return { shell: shell.build(), solid: solid.build() };
}

/** Two slanting reflections on each pane, so that the windows read as glass. */
function buildShine(): BufferGeometry {
  const shape = (left: number, width: number) => {
    const streak = new Shape();
    streak.moveTo(left, 0.14);
    streak.lineTo(left + width, 0.14);
    streak.lineTo(left + width + 0.22, 0.72);
    streak.lineTo(left + 0.22, 0.72);
    streak.closePath();
    return streak;
  };
  return new ShapeGeometry([
    shape(-0.6, 0.09),
    shape(-0.47, 0.03),
    shape(0.16, 0.09),
    shape(0.29, 0.03),
  ]);
}

export function createStoveScene(seed: number): StoveScene {
  const { shell, solid } = build(createRandom(seed), seed);
  const material = new MeshLambertMaterial({ vertexColors: true });
  const around = new Mesh(shell, material);
  around.receiveShadow = true;
  const body = new Mesh(solid, material);
  body.castShadow = true;
  body.receiveShadow = true;

  const shineGeometry = buildShine();
  const shineMaterial = new MeshBasicMaterial({
    color: palette.uiText,
    transparent: true,
    opacity: 0.07,
    depthWrite: false,
    side: DoubleSide,
  });
  const shine = new Mesh(shineGeometry, shineMaterial);
  shine.position.z = BODY_FRONT + 0.02;
  // In front of the flames.
  shine.renderOrder = 2;

  const root = new Group();
  root.add(around, body, shine);

  return {
    root,
    dispose() {
      shell.dispose();
      solid.dispose();
      material.dispose();
      shineGeometry.dispose();
      shineMaterial.dispose();
    },
  };
}
