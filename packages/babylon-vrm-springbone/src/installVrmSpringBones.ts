import { SceneLoader } from '@babylonjs/core';
import type { GLTFFileLoader } from '@babylonjs/loaders/glTF/glTFFileLoader';
import { registerVRMSpringBoneLoaderExtension } from './registerVRMSpringBoneLoaderExtension';
import { VRMSpringBoneLoaderExtension } from './VRMSpringBoneLoaderExtension';
import type { VRMSpringBoneManager } from './VRMSpringBoneManager';

export interface SpringBoneCapture {
  getManager(): VRMSpringBoneManager | null;
  dispose(): void;
}

/**
 * Subscribe just before a `loadVrmAsync` call to capture the
 * `VRMSpringBoneLoaderExtension` it instantiates. Returns a handle
 * with `getManager()` (the populated manager once loading resolves)
 * and `dispose()` to release the observer.
 */
export function beforeLoadVrmCaptureSpringBones(): SpringBoneCapture {
  registerVRMSpringBoneLoaderExtension();

  let captured: VRMSpringBoneLoaderExtension | null = null;
  const obs = SceneLoader.OnPluginActivatedObservable.addOnce((plugin) => {
    const gltfPlugin = plugin as unknown as GLTFFileLoader;
    if (typeof gltfPlugin.onExtensionLoadedObservable?.add !== 'function') return;
    gltfPlugin.onExtensionLoadedObservable.add((ext) => {
      if (ext instanceof VRMSpringBoneLoaderExtension) captured = ext;
    });
  });

  return {
    getManager: () => (captured !== null ? (captured as VRMSpringBoneLoaderExtension).manager : null),
    dispose: () => SceneLoader.OnPluginActivatedObservable.remove(obs),
  };
}
