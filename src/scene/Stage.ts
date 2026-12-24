import { Color, MathUtils, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { palette } from '../palette';

const FIELD_OF_VIEW = 35;
/** The middle of the fireplace, which reaches from the floor to the top of the mantel. */
const LOOK_HEIGHT = 0.77;
/** The eye is this much higher than the middle, per metre of distance. */
const EYE_RISE = 0.07;
/** Front of the stonework, nearest to the camera. The fireplace is fitted to the window here. */
const FRONT = 0.45;
const FIT_HEIGHT = 1.82;
/** Mantel included in wide windows; hearth opening and most of the pillars in tall ones. */
const FIT_WIDTH_WIDE = 3.22;
const FIT_WIDTH_TALL = 2.4;
const DRIFT_ANGLE = MathUtils.degToRad(1.5);
const DRIFT_SECONDS = 40;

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
  /** idle camera drift; still when reduced motion is on */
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
 * `angle` orbits around the hearth, in radians.
 */
export function placeCamera(camera: PerspectiveCamera, angle: number): void {
  const { aspect } = camera;
  const wide = MathUtils.clamp((aspect - 1) / 0.5, 0, 1);
  const width = MathUtils.lerp(FIT_WIDTH_TALL, FIT_WIDTH_WIDE, wide);
  const halfHeight = Math.max(FIT_HEIGHT, width / aspect) / 2;
  const distance = FRONT + halfHeight / Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2));
  camera.position.set(
    Math.sin(angle) * distance,
    LOOK_HEIGHT + EYE_RISE * distance,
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
  let angle = 0;

  return {
    scene,
    camera,

    resize(width, height, pixelRatio) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      placeCamera(camera, angle);
    },

    update(time, reducedMotion) {
      angle = reducedMotion ? 0 : Math.sin((time / DRIFT_SECONDS) * Math.PI * 2) * DRIFT_ANGLE;
      placeCamera(camera, angle);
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
