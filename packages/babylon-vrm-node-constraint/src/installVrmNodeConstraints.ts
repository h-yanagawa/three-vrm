import type { Observer, Scene } from '@babylonjs/core';
import type { BabylonVRM } from '@h-yanagawa/babylon-vrm-core';
import { SceneLoader } from '@babylonjs/core';
import type { GLTFFileLoader } from '@babylonjs/loaders/glTF/glTFFileLoader';
import { registerVRMNodeConstraintLoaderExtension } from './registerVRMNodeConstraintLoaderExtension';
import { VRMNodeConstraintLoaderExtension } from './VRMNodeConstraintLoaderExtension';
import type { VRMNodeConstraintManager } from './VRMNodeConstraintManager';

/**
 * Subscribe once to capture the VRMNodeConstraintLoaderExtension that
 * the next `loadVrmAsync` call instantiates. The returned object has a
 * `dispose()` that removes the observer (call before the next load if
 * you want to release it without loading).
 *
 * Usage:
 *   const capture = beforeLoadVrmCaptureNodeConstraints();
 *   const vrm = await loadVrmAsync(scene, url);
 *   const manager = capture.getManager();
 *   if (manager) attachVrmNodeConstraintsUpdate(scene, manager);
 */
export interface NodeConstraintCapture {
  getManager(): VRMNodeConstraintManager | null;
  dispose(): void;
}

export function beforeLoadVrmCaptureNodeConstraints(): NodeConstraintCapture {
  registerVRMNodeConstraintLoaderExtension();

  let captured: VRMNodeConstraintLoaderExtension | null = null;

  const pluginObserver = SceneLoader.OnPluginActivatedObservable.addOnce((plugin) => {
    const gltfPlugin = plugin as unknown as GLTFFileLoader;
    if (typeof gltfPlugin.onExtensionLoadedObservable?.add !== 'function') return;
    gltfPlugin.onExtensionLoadedObservable.add((ext) => {
      if (ext instanceof VRMNodeConstraintLoaderExtension) captured = ext;
    });
  });

  return {
    getManager: () => (captured !== null ? (captured as VRMNodeConstraintLoaderExtension).manager : null),
    dispose: () => {
      SceneLoader.OnPluginActivatedObservable.remove(pluginObserver);
    },
  };
}

/**
 * Wires the constraint manager into the scene's `onBeforeRenderObservable`.
 * The constraint update runs after Babylon's animation pass and before
 * each frame, mirroring three-vrm's typical setup. Returns an Observer
 * the caller can `remove` later.
 *
 * Constraint update should run AFTER humanoid update — `BabylonVRM.update`
 * already handles humanoid, so the recommended call site is:
 *
 *   scene.onBeforeRenderObservable.add(() => {
 *     vrm.update(engine.getDeltaTime() / 1000);
 *     manager.update();
 *   });
 *
 * This helper just packages that pattern. Pass the return value to
 * `scene.onBeforeRenderObservable.remove()` to detach.
 */
export function attachVrmNodeConstraintsUpdate(
  scene: Scene,
  manager: VRMNodeConstraintManager,
  vrm: BabylonVRM,
): Observer<Scene> {
  // Babylon's onBeforeRenderObservable callback signature is
  // `(eventData: Scene) => void`. Use a thin closure to drive the VRM
  // and the constraint manager in lockstep.
  return scene.onBeforeRenderObservable.add(() => {
    const delta = scene.getEngine().getDeltaTime() / 1000;
    vrm.update(delta);
    manager.update();
  }) as Observer<Scene>;
}
