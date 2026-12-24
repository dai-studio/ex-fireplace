import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  type Color,
  CylinderGeometry,
  Matrix4,
  Vector3,
} from 'three';

/** Colours vary by up to this much in lightness from facet to facet. */
const SHADE = 0.06;
/** How much light the thickest soot takes away. */
const SOOT_DARKNESS = 0.9;

export interface Piece {
  /** one colour, or a choice by the facet's direction before it is placed */
  color: Color | ((normal: Vector3) => Color);
  /** where to put the piece */
  matrix?: Matrix4;
  /** how sooty each corner is, from 0 to 1, by its place in the room */
  soot?: (place: Vector3) => number;
  /** largest random shift of each corner, in metres */
  rough?: number;
}

/** Collects many hand-made looking pieces into one mesh, so they draw in a single call. */
export function createFacets(random: () => number) {
  const positions: number[] = [];
  const colors: number[] = [];
  const identity = new Matrix4();
  const corners = [new Vector3(), new Vector3(), new Vector3()] as const;
  const [a, b, c] = corners;
  const edge = new Vector3();
  const normal = new Vector3();

  return {
    add(source: BufferGeometry, { color, matrix = identity, soot, rough = 0 }: Piece): void {
      const position = source.getAttribute('position');
      const index = source.getIndex();
      const count = index ? index.count : position.count;

      // Corners at the same place move together, so pieces stay closed.
      const shifts = new Map<string, Vector3>();
      const shift = (p: Vector3) => {
        const key = [p.x, p.y, p.z].map((v) => Math.round(v * 1e4)).join();
        let value = shifts.get(key);
        if (!value) {
          value = new Vector3(random() - 0.5, random() - 0.5, random() - 0.5);
          value.multiplyScalar(rough * 2);
          shifts.set(key, value);
        }
        return value;
      };

      for (let i = 0; i < count; i += 3) {
        corners.forEach((corner, k) => {
          corner.fromBufferAttribute(position, index ? index.getX(i + k) : i + k);
        });
        normal.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
        const facet = typeof color === 'function' ? color(normal) : color;
        const shade = 1 + (random() * 2 - 1) * SHADE;
        for (const corner of corners) {
          if (rough > 0) corner.add(shift(corner));
          corner.applyMatrix4(matrix);
          positions.push(corner.x, corner.y, corner.z);
          const tone = shade * (soot ? 1 - SOOT_DARKNESS * soot(corner) : 1);
          colors.push(facet.r * tone, facet.g * tone, facet.b * tone);
        }
      }
      source.dispose();
    },

    build(): BufferGeometry {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
      geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
      geometry.computeVertexNormals();
      return geometry;
    },
  };
}

export type Facets = ReturnType<typeof createFacets>;

/** A block with worn, rounded corners. */
export function createStone(
  width: number,
  height: number,
  depth: number,
  segments: readonly [number, number, number] = [2, 2, 2],
): BufferGeometry {
  const geometry = new BoxGeometry(width, height, depth, ...segments);
  const position = geometry.getAttribute('position');
  const worn = Math.min(width, height, depth) * 0.1;
  const p = new Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const onX = Math.abs(p.x) > width / 2 - 1e-6;
    const onY = Math.abs(p.y) > height / 2 - 1e-6;
    const onZ = Math.abs(p.z) > depth / 2 - 1e-6;
    const outer = Number(onX) + Number(onY) + Number(onZ);
    const inset = outer === 3 ? worn : outer === 2 ? worn * 0.45 : 0;
    position.setXYZ(
      i,
      onX ? p.x - Math.sign(p.x) * inset : p.x,
      onY ? p.y - Math.sign(p.y) * inset : p.y,
      onZ ? p.z - Math.sign(p.z) * inset : p.z,
    );
  }
  return geometry;
}

/** A log lying along the y axis. */
export function createLog(
  radius: number,
  length: number,
  segments = 3,
  taper = 0.94,
): BufferGeometry {
  return new CylinderGeometry(radius * taper, radius, length, 9, segments);
}

/** A forged bar along the y axis, five-sided. */
export function createBar(radius: number, length: number): BufferGeometry {
  return new CylinderGeometry(radius * 0.9, radius, length, 5, 1);
}
