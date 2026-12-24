import { Color, Euler, Matrix4, PlaneGeometry, Quaternion, Vector3 } from 'three';
import { palette } from '../palette';
import { createLog, type Facets } from './facets';

export const ROOM_HALF = 6.5;
export const ROOM_TOP = 4.2;
export const BOARD = 0.24;
const BOARD_LENGTH = 2.4;
const SEAM = 0.014;

const upright = new Quaternion();
const one = new Vector3(1, 1, 1);

export function at(x: number, y: number, z: number, turn?: Euler): Matrix4 {
  const rotation = turn ? new Quaternion().setFromEuler(turn) : upright;
  return new Matrix4().compose(new Vector3(x, y, z), rotation, one);
}

/** Places a piece built along the y axis so that it runs from one point to another. */
export function along(from: Vector3, to: Vector3): Matrix4 {
  const direction = new Vector3().subVectors(to, from).normalize();
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction);
  return new Matrix4().compose(new Vector3().lerpVectors(from, to, 0.5), rotation, one);
}

export const dimmed = (hex: string, amount: number) => new Color(hex).multiplyScalar(amount);

const bark = new Color(palette.logBark);
const cut = new Color(palette.logEnd);
export const logColor = (normal: Vector3) => (Math.abs(normal.y) > 0.9 ? cut : bark);

/**
 * One flat floor: seams are dark strips between the boards. Real gaps this thin would shimmer
 * while the camera moves. `start` is where the first board begins.
 */
export function layFloor(facets: Facets, random: () => number, start: number, y = 0): void {
  const seam = dimmed(palette.mantelWood, 0.16);
  const lie = (x: number, z: number, width: number, depth: number, color: Color) =>
    facets.add(new PlaneGeometry(width, depth), {
      color,
      matrix: at(x + width / 2, y, z + depth / 2, new Euler(-Math.PI / 2, 0, 0)),
    });
  for (let z = start, row = 0; z < 5.4; z += BOARD, row++) {
    const left = -ROOM_HALF - (row % 3) * 0.8;
    lie(left, z, ROOM_HALF - left + BOARD_LENGTH, SEAM, seam);
    for (let x = left; x < ROOM_HALF; x += BOARD_LENGTH) {
      lie(x, z + SEAM, SEAM, BOARD - SEAM, seam);
      const wood = dimmed(palette.mantelWood, 0.5 + (0.68 - 0.5) * random());
      lie(x + SEAM, z + SEAM, BOARD_LENGTH - SEAM, BOARD - SEAM, wood);
    }
  }
}

/** A pile of firewood, cut ends toward the room. */
export function stackPile(
  facets: Facets,
  random: () => number,
  left: number,
  floor: number,
  z: number,
): void {
  const between = (min: number, max: number) => min + (max - min) * random();
  const pileRadius = 0.125;
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 3 - row; i++) {
      const x = left + (i + row / 2) * pileRadius * 2.04;
      const y = floor + pileRadius + row * pileRadius * 1.76;
      const front = z + between(-0.05, 0.05);
      facets.add(createLog(pileRadius * between(0.92, 1), 0.55, 2), {
        color: logColor,
        matrix: along(new Vector3(x, y, front), new Vector3(x + between(-0.01, 0.01), y, z - 0.55)),
        rough: 0.008,
      });
    }
  }
}
