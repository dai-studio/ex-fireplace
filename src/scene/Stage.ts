import { Color, MathUtils, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { palette } from '../palette';

const FIELD_OF_VIEW = 35;
/** The middle of the flames, which is also the middle of the window. */
const LOOK_HEIGHT = 0.57;
/** The eye is this much higher than the middle, per metre of distance. */
const EYE_RISE = 0.08;
/** Front of the stonework, nearest to the camera. The fireplace is fitted to the window here. */
const FRONT = 0.45;
/** Reaches from the middle of the flames to just above the mantel, and as far down. */
const FIT_HEIGHT = 2.14;
/** Mantel included in wide windows; hearth opening and most of the pillars in tall ones. */
const FIT_WIDTH_WIDE = 3.22;
const FIT_WIDTH_TALL = 2.4;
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
 * Moves the camera as close as it can be while the fireplace still fits the window.
 * `phase` is the place on the oval, in radians; without it the camera is in the middle.
 */
export function placeCamera(camera: PerspectiveCamera, phase?: number): void {
  const angle = phase === undefined ? 0 : Math.sin(phase) * OVAL.turn;
  const rise = EYE_RISE + (phase === undefined ? 0 : Math.cos(phase) * OVAL.rise);
  const { aspect } = camera;
  const wide = MathUtils.clamp((aspect - 1) / 0.5, 0, 1);
  const width = MathUtils.lerp(FIT_WIDTH_TALL, FIT_WIDTH_WIDE, wide);
  const halfHeight = Math.max(FIT_HEIGHT, width / aspect) / 2;
  const distance = FRONT + halfHeight / Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2));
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

  return {
    scene,
    camera,

    resize(width, height, pixelRatio) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      placeCamera(camera, phase);
    },

    update(time, reducedMotion) {
      phase = reducedMotion ? undefined : (time / OVAL.seconds) * Math.PI * 2;
      placeCamera(camera, phase);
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
