import { SceneLoader } from '@babylonjs/core';
import type { GLTFFileLoader } from '@babylonjs/loaders/glTF/glTFFileLoader';
import type { MToonMaterial } from './MToonMaterial';
import { MToonMaterialLoaderExtension } from './MToonMaterialLoaderExtension';
import { registerMToonMaterialLoaderExtension } from './registerMToonMaterialLoaderExtension';

export interface MToonMaterialCapture {
  getMaterials(): Map<number, MToonMaterial>;
  dispose(): void;
}

/**
 * Subscribe just before a `loadVrmAsync` call to capture every
 * `MToonMaterial` the loader extension creates. Returns a handle whose
 * `getMaterials()` is keyed by glTF material index.
 */
export function beforeLoadVrmCaptureMToonMaterials(): MToonMaterialCapture {
  registerMToonMaterialLoaderExtension();

  let captured: MToonMaterialLoaderExtension | null = null;
  const obs = SceneLoader.OnPluginActivatedObservable.addOnce((plugin) => {
    const gltfPlugin = plugin as unknown as GLTFFileLoader;
    if (typeof gltfPlugin.onExtensionLoadedObservable?.add !== 'function') return;
    gltfPlugin.onExtensionLoadedObservable.add((ext) => {
      if (ext instanceof MToonMaterialLoaderExtension) captured = ext;
    });
  });

  return {
    getMaterials: () => (captured !== null ? (captured as MToonMaterialLoaderExtension).materials : new Map()),
    dispose: () => SceneLoader.OnPluginActivatedObservable.remove(obs),
  };
}
