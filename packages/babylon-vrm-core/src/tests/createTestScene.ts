import { FreeCamera, NullEngine, Scene, Vector3 } from '@babylonjs/core';

/**
 * Spins up a headless Babylon scene for tests, including a dummy camera
 * so `scene.render()` doesn't throw "No camera defined".
 *
 * Returned engine + scene must be `dispose()`d by the caller (typically
 * in an `afterEach`) to avoid leaking WebGL state across tests.
 */
export function createTestScene(): { engine: NullEngine; scene: Scene } {
  const engine = new NullEngine({
    renderHeight: 256,
    renderWidth: 256,
    textureSize: 256,
    deterministicLockstep: false,
    lockstepMaxSteps: 4,
  });
  const scene = new Scene(engine);
  // Render path requires an active camera even when nothing is drawn.
  new FreeCamera('test-camera', new Vector3(0, 0, -5), scene);
  return { engine, scene };
}
