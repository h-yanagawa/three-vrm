import {
  loadVrmAsync as coreLoadVrmAsync,
  type BabylonVRM,
  type LoadVrmAsyncOptions,
} from '@h-yanagawa/babylon-vrm-core';
import { beforeLoadVrmCaptureMToonMaterials } from '@h-yanagawa/babylon-vrm-materials-mtoon';
import type { Scene } from '@babylonjs/core';
import { registerAllVRMLoaderExtensions } from './registerAll';

/**
 * Umbrella `loadVrmAsync` that wires every sub-package's loader
 * extension into the load *and* hooks per-frame work that
 * `babylon-vrm-core` alone can't drive (notably MToon UV animation).
 *
 * Mirrors three-vrm's `VRMLoaderPlugin` + `vrm.update(delta)` flow:
 * the umbrella collects MToon materials produced by
 * `MToonMaterialLoaderExtension` during the load and pushes them
 * onto `BabylonVRM.materials`, so the existing
 * `vrm.update(delta)` already-ticking those materials is enough to
 * make UV animation play.
 */
export async function loadVrmAsync(
  scene: Scene,
  source: string | File | ArrayBufferView,
  options: LoadVrmAsyncOptions = {},
): Promise<BabylonVRM> {
  registerAllVRMLoaderExtensions();

  // Capture MToon materials produced during this load. The capture
  // helper subscribes once-only to `OnPluginActivatedObservable`, so
  // it must be installed *before* `coreLoadVrmAsync` kicks off.
  const mtoonCapture = beforeLoadVrmCaptureMToonMaterials();
  let vrm: BabylonVRM;
  try {
    vrm = await coreLoadVrmAsync(scene, source, options);
  } finally {
    mtoonCapture.dispose();
  }

  for (const [, m] of mtoonCapture.getMaterials()) {
    vrm.materials.push(m);
  }
  return vrm;
}
