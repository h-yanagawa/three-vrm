import { LoadAssetContainerAsync, SceneLoader } from '@babylonjs/core';
import type { Scene, TransformNode } from '@babylonjs/core';
import type { GLTFFileLoader } from '@babylonjs/loaders/glTF/glTFFileLoader';
import { BabylonVRM } from './BabylonVRM';
import { registerVRMCoreLoaderExtension } from './loader/registerVRMCoreLoaderExtension';
import { VRMCoreLoaderExtension, type VRMCoreLoaderExtensionOptions } from './loader/VRMCoreLoaderExtension';

export interface LoadVrmAsyncOptions {
  vrmCore?: VRMCoreLoaderExtensionOptions;
  /**
   * Override the file extension hint passed to Babylon's scene loader.
   * `.vrm` files are glTF binary, so we hint `.glb` by default.
   */
  pluginExtension?: string;
  onProgress?: (event: { lengthComputable: boolean; loaded: number; total: number }) => void;
  /**
   * VRM avatars are authored in glTF's right-handed coordinate system.
   * Babylon's default scene is left-handed, which causes node-constraint
   * math (and any code that decomposes world matrices) to come out
   * Y-flipped on hips skinning. We default to forcing
   * `scene.useRightHandedSystem = true` on the supplied scene during
   * load. Pass `false` to opt out — only sensible if the caller has
   * already configured the coordinate system or has built the rest of
   * their scene around the left-handed default.
   */
  forceRightHandedSystem?: boolean;
}

/**
 * Top-level helper that loads a `.vrm` (or `.glb`) file into the given
 * Babylon scene and returns a populated {@link BabylonVRM}.
 *
 * Mechanics:
 *   1. Lazily register the `VRMC_vrm` glTF loader extension (idempotent).
 *   2. Hook `SceneLoader.OnPluginActivatedObservable` to capture the
 *      `GLTFFileLoader` plugin instance about to handle this load, then
 *      via its `onExtensionLoadedObservable` capture our own extension.
 *   3. Call `LoadAssetContainerAsync`, await completion.
 *   4. Read the captured extension's `runtime` field (populated in
 *      `onReady()`).
 *   5. Add resources to the scene and wrap in a `BabylonVRM`.
 */
export async function loadVrmAsync(
  scene: Scene,
  source: string | File | ArrayBufferView,
  options: LoadVrmAsyncOptions = {},
): Promise<BabylonVRM> {
  if (options.forceRightHandedSystem !== false && !scene.useRightHandedSystem) {
    scene.useRightHandedSystem = true;
  }

  registerVRMCoreLoaderExtension(options.vrmCore ?? {});

  let capturedExtension: VRMCoreLoaderExtension | null = null;

  // Subscribe just-in-time so we only capture the next plugin activation.
  const pluginObserver = SceneLoader.OnPluginActivatedObservable.addOnce((plugin) => {
    const gltfPlugin = plugin as unknown as GLTFFileLoader;
    if (typeof gltfPlugin.onExtensionLoadedObservable?.add === 'function') {
      gltfPlugin.onExtensionLoadedObservable.add((ext) => {
        if (ext instanceof VRMCoreLoaderExtension) {
          capturedExtension = ext;
        }
      });
    }
  });

  try {
    const container = await LoadAssetContainerAsync(source, scene, {
      pluginExtension: options.pluginExtension ?? '.glb',
      onProgress: options.onProgress,
    });

    container.addAllToScene();

    const rootNode: TransformNode = container.rootNodes[0] as TransformNode;
    const runtime = capturedExtension !== null ? (capturedExtension as VRMCoreLoaderExtension).runtime : null;

    return new BabylonVRM({
      scene,
      container,
      rootNode,
      meta: runtime?.meta ?? null,
      humanoid: runtime?.humanoid ?? null,
      expressionManager: runtime?.expressionManager ?? null,
      firstPerson: runtime?.firstPerson ?? null,
      lookAt: runtime?.lookAt ?? null,
    });
  } finally {
    SceneLoader.OnPluginActivatedObservable.remove(pluginObserver);
  }
}
