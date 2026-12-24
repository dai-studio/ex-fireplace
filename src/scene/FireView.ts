import type { Tier } from '../core/QualityGovernor';
import type { FireState } from '../types';
import { createEmberSystem } from './EmberSystem';
import { createFireLight } from './FireLight';
import { createFlameMesh, type FlameTuning } from './FlameMesh';
import { createHearthScene } from './HearthScene';
import { createStage, type Place, type StageStats } from './Stage';
import { createStoveScene, type StoveScene } from './StoveScene';

export const tiers: Record<
  Tier,
  { pixelRatio: number; shadow: 0 | 512 | 1024; embers: number; fps: number }
> = {
  high: { pixelRatio: 2, shadow: 1024, embers: 60, fps: 60 },
  medium: { pixelRatio: 1.5, shadow: 512, embers: 40, fps: 60 },
  low: { pixelRatio: 1, shadow: 0, embers: 20, fps: 30 },
};

/** The whole 3D picture. Creating or drawing it throws when the device cannot show it. */
export interface FireView {
  readonly flame: FlameTuning;
  readonly graphics: string;
  readonly place: Place;
  /** moves the same fire to the fireplace or the stove */
  setPlace(place: Place): void;
  configure(tier: Tier, reducedMotion: boolean): void;
  /** fits the picture to its container */
  fit(): void;
  /** dt: seconds, already clamped */
  update(state: Readonly<FireState>, dt: number): void;
  warmUp(): Promise<void>;
  render(): void;
  stats(): StageStats;
  dispose(): void;
}

export function createFireView(
  canvas: HTMLCanvasElement,
  container: HTMLElement,
  seed: number,
): FireView {
  const stage = createStage(canvas);
  const hearth = createHearthScene(seed);
  const light = createFireLight(seed);
  const flame = createFlameMesh(seed);
  const embers = createEmberSystem(seed);
  stage.scene.add(hearth.root, light.root, flame.root, embers.root);

  // Built when it is first asked for: most visitors never see it.
  let stove: StoveScene | undefined;
  let place: Place = 'fireplace';
  let time = 0;
  let maxPixelRatio = 1;
  let reduced = false;

  const fit = () => {
    const { clientWidth: width, clientHeight: height } = container;
    if (width === 0 || height === 0) return;
    stage.resize(width, height, Math.min(window.devicePixelRatio, maxPixelRatio));
  };

  return {
    flame: flame.tuning,
    get graphics() {
      return stage.graphics;
    },
    fit,

    get place() {
      return place;
    },

    setPlace(next) {
      place = next;
      const inStove = place === 'stove';
      if (inStove && !stove) {
        stove = createStoveScene(seed);
        stage.scene.add(stove.root);
      }
      if (stove) stove.root.visible = inStove;
      hearth.surround.visible = !inStove;
      flame.enclose(inStove);
      stage.setPlace(place);
    },

    configure(tier, reducedMotion) {
      const { pixelRatio, shadow, embers: count } = tiers[tier];
      maxPixelRatio = pixelRatio;
      reduced = reducedMotion;
      light.setShadow(shadow);
      embers.setMax(reducedMotion ? 0 : count);
      fit();
    },

    update(state, dt) {
      time += dt;
      hearth.update(state, time, reduced);
      light.update(state, time, reduced);
      flame.update(state, time, reduced);
      embers.update(state, dt);
      stage.update(time, reduced);
    },

    warmUp: () => stage.warmUp(),
    render: () => stage.render(),
    stats: () => stage.stats(),

    dispose() {
      hearth.dispose();
      stove?.dispose();
      light.dispose();
      flame.dispose();
      embers.dispose();
      stage.dispose();
    },
  };
}
