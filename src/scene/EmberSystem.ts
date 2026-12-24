import {
  DynamicDrawUsage,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  TetrahedronGeometry,
} from 'three';
import { createRandom } from '../core/random';
import { palette } from '../palette';
import type { FireState } from '../types';

export const EMBER_POOL = 60;
const EMBERS_PER_SECOND = 6;
/** Embers burn out below the top of the hearth opening, at 1.1 m, so none pass through the stone. */
const CEILING = 1;

export interface EmberSystem {
  readonly root: InstancedMesh;
  setMax(count: number): void;
  update(state: Readonly<FireState>, dt: number): void;
  dispose(): void;
}

const between = (random: () => number, min: number, max: number) => min + (max - min) * random();

export function createEmberSystem(seed: number): EmberSystem {
  const random = createRandom(seed);
  const geometry = new TetrahedronGeometry(1);
  const material = new MeshBasicMaterial({ color: palette.ember });
  const mesh = new InstancedMesh(geometry, material, EMBER_POOL);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;

  // A fixed pool, reused for ever. An ember is alive while age < life.
  const embers = Array.from({ length: EMBER_POOL }, () => ({
    age: 0,
    life: 0,
    x: 0,
    y: 0,
    z: 0,
    rise: 0,
    wander: 0,
    phase: 0,
    size: 0,
  }));
  const pose = new Object3D();
  let max = EMBER_POOL;
  let owed = 0;

  const start = (intensity: number) => {
    for (let i = 0; i < max; i++) {
      const ember = embers[i];
      if (!ember || ember.age < ember.life) continue;
      ember.age = 0;
      ember.life = between(random, 1.5, 3.5);
      ember.x = between(random, -0.42, 0.42);
      ember.y = between(random, 0.1, 0.45) * intensity;
      ember.z = between(random, -0.18, 0.18);
      ember.rise = between(random, 0.22, 0.52);
      ember.life = Math.min(ember.life, (CEILING - ember.y) / ember.rise);
      ember.wander = between(random, 0.04, 0.12);
      ember.phase = between(random, 0, Math.PI * 2);
      ember.size = between(random, 0.008, 0.017);
      return;
    }
  };

  return {
    root: mesh,

    setMax(count) {
      max = Math.min(count, EMBER_POOL);
      for (let i = max; i < EMBER_POOL; i++) {
        const ember = embers[i];
        if (ember) ember.life = 0;
      }
    },

    update(state, dt) {
      owed += dt * EMBERS_PER_SECOND * state.intensity;
      for (; owed >= 1; owed--) start(state.intensity);

      for (let i = 0; i < EMBER_POOL; i++) {
        const ember = embers[i];
        if (!ember) continue;
        ember.age += dt;
        const left = Math.max(0, 1 - ember.age / ember.life || 0);
        // Wander grows with age, so embers leave the flame cleanly.
        const drift = ember.wander * ember.age;
        const swing = ember.phase + ember.age * 2.3;
        pose.position.set(
          ember.x + Math.sin(swing) * drift,
          ember.y + ember.rise * ember.age,
          ember.z + Math.cos(swing * 0.8) * drift,
        );
        pose.rotation.set(swing, swing * 1.3, 0);
        pose.scale.setScalar(ember.size * Math.min(1, left * 2));
        pose.updateMatrix();
        mesh.setMatrixAt(i, pose.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },

    dispose() {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
