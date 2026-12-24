import { Color, MathUtils, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { palette } from '../palette';

const FIELD_OF_VIEW = 35;
/** The middle of the flames, which is also the middle of the window. */
const LOOK_HEIGHT = 0.57;
/** The eye is this much higher than the middle, per metre of distance. */
const EYE_RISE = 0.08;

/** What has to fit in the window, in metres. */
export interface Fit {
  /** nearest to the camera, where the sizes are measured */
  front: number;
  /** as far above the middle of the flames as below */
  height: number;
  widthWide: number;
  widthTall: number;
}
export const fits = {
  /**
   * Up to just above the mantel, which is included in wide windows. Tall windows show the hearth
   * opening and most of the pillars.
   */
  fireplace: { front: 0.45, height: 2.14, widthWide: 3.22, widthTall: 2.4 },
  /** The whole stove, from its feet to the first joint of the flue pipe. */
  stove: { front: 0.6, height: 2.36, widthWide: 2.7, widthTall: 2.4 },
} as const satisfies Record<string, Fit>;
export type Place = keyof typeof fits;

/** The camera follows a slow oval around the fire, wide and low, which shows the depth of the room. */
export const OVAL = { turn: MathUtils.degToRad(8), rise: 0.045, seconds: 80 } as const;

export interface StageStats {
  triangles: number;
  drawCalls: number;
  geometries: number;
  textures: number;
}

export interface Stage {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** chooses what the camera frames */
  setPlace(place: Place): void;
  resize(width: number, height: number, pixelRatio: number): void;
  /** moves the camera along its oval; still when reduced motion is on */
  update(time: number, reducedMotion: boolean): void;
  /** compiles shaders ahead of the first render, to avoid a stutter */
  warmUp(): Promise<void>;
  render(): void;
  /** what the last frame drew, shadow pass included, and what is held in memory */
  stats(): StageStats;
  /** name of the graphics card or software renderer */
  readonly graphics: string;
  dispose(): void;
}

/**
 * Moves the camera as close as it can be while the fireplace or the stove still fits the window.
 * `phase` is the place on the oval, in radians; without it the camera is in the middle.
 */
export function placeCamera(
  camera: PerspectiveCamera,
  phase?: number,
  fit: Fit = fits.fireplace,
): void {
  const angle = phase === undefined ? 0 : Math.sin(phase) * OVAL.turn;
  const rise = EYE_RISE + (phase === undefined ? 0 : Math.cos(phase) * OVAL.rise);
  const { aspect } = camera;
  const wide = MathUtils.clamp((aspect - 1) / 0.5, 0, 1);
  const width = MathUtils.lerp(fit.widthTall, fit.widthWide, wide);
  const halfHeight = Math.max(fit.height, width / aspect) / 2;
  const distance = fit.front + halfHeight / Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2));
  camera.position.set(
    Math.sin(angle) * distance,
    LOOK_HEIGHT + rise * distance,
    Math.cos(angle) * distance,
  );
  camera.lookAt(0, LOOK_HEIGHT, 0);
}

export function createCamera(): PerspectiveCamera {
  return new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.5, 40);
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  // Without this, three.js only logs a broken shader and the page would stay empty.
  renderer.debug.onShaderError = (gl, program) => {
    if (gl.isContextLost()) return;
    throw new Error(`A shader failed to build: ${gl.getProgramInfoLog(program)}`);
  };
  const scene = new Scene();
  scene.background = new Color(palette.background);
  const camera = createCamera();
  let phase: number | undefined;
  let fit: Fit = fits.fireplace;

  return {
    scene,
    camera,

    setPlace(place) {
      fit = fits[place];
      placeCamera(camera, phase, fit);
    },

    resize(width, height, pixelRatio) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      placeCamera(camera, phase, fit);
    },

    update(time, reducedMotion) {
      phase = reducedMotion ? undefined : (time / OVAL.seconds) * Math.PI * 2;
      placeCamera(camera, phase, fit);
    },

    async warmUp() {
      // Without this extension compileAsync gains nothing and logs a warning.
      if (renderer.extensions.has('KHR_parallel_shader_compile')) {
        await renderer.compileAsync(scene, camera);
      } else {
        renderer.compile(scene, camera);
      }
    },

    render() {
      renderer.render(scene, camera);
    },

    stats() {
      const { info } = renderer;
      return {
        triangles: info.render.triangles,
        drawCalls: info.render.calls,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
      };
    },

    get graphics() {
      const gl = renderer.getContext();
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    },

    dispose() {
      renderer.dispose();
    },
  };
}
