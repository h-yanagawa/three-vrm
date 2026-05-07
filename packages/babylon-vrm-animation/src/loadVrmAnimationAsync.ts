import { LoadAssetContainerAsync, SceneLoader } from '@babylonjs/core';
import type { Scene } from '@babylonjs/core';
import type { GLTFFileLoader } from '@babylonjs/loaders/glTF/glTFFileLoader';
import { registerVRMAnimationLoaderExtension } from './registerVRMAnimationLoaderExtension';
import { VRMAnimationLoaderExtension } from './VRMAnimationLoaderExtension';
import type { VRMAnimation } from './VRMAnimation';

export interface LoadVrmAnimationAsyncOptions {
  /** Defaults to `.glb` (.vrma is glTF binary). */
  pluginExtension?: string;
  onProgress?: (event: { lengthComputable: boolean; loaded: number; total: number }) => void;
}

/**
 * Loads a `.vrma` file and returns the parsed `VRMAnimation[]`.
 *
 * Mirrors `loadVrmAsync`'s observer-capture pattern (see core
 * package). The Babylon scene is required because the underlying
 * `LoadAssetContainerAsync` needs one — the resulting AssetContainer
 * is disposed before returning since `.vrma` files contribute only
 * keyframe data, no meshes/materials.
 */
export async function loadVrmAnimationAsync(
  scene: Scene,
  source: string | File | ArrayBufferView,
  options: LoadVrmAnimationAsyncOptions = {},
): Promise<VRMAnimation[]> {
  registerVRMAnimationLoaderExtension();

  let captured: VRMAnimationLoaderExtension | null = null;
  const pluginObserver = SceneLoader.OnPluginActivatedObservable.addOnce((plugin) => {
    const gltfPlugin = plugin as unknown as GLTFFileLoader;
    if (typeof gltfPlugin.onExtensionLoadedObservable?.add === 'function') {
      gltfPlugin.onExtensionLoadedObservable.add((ext) => {
        if (ext instanceof VRMAnimationLoaderExtension) captured = ext;
      });
    }
  });

  let container;
  try {
    container = await LoadAssetContainerAsync(source, scene, {
      pluginExtension: options.pluginExtension ?? '.glb',
      onProgress: options.onProgress,
    });
  } finally {
    SceneLoader.OnPluginActivatedObservable.remove(pluginObserver);
  }

  const animations = captured !== null ? ((await (captured as VRMAnimationLoaderExtension).runtimePromise) ?? []) : [];

  // .vrma files are keyframe-only. The container's nodes/meshes are
  // empty placeholders — disposing them now keeps the scene clean.
  container.dispose();

  return animations;
}
