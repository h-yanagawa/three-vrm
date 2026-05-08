import type { AbstractMesh, AssetContainer, Scene, TransformNode } from '@babylonjs/core';
import type { VRMExpressionManager } from './expressions/VRMExpressionManager';
import type { VRMFirstPerson } from './firstPerson/VRMFirstPerson';
import type { VRMHumanoid } from './humanoid/VRMHumanoid';
import type { VRMLookAt } from './lookAt/VRMLookAt';
import type { VRMMeta } from './meta/VRMMeta';

/**
 * Duck-typed material that exposes a per-frame `update(delta)`.
 * Mirrors three-vrm's `VRM.materials.forEach(m => m.update?.(delta))`
 * pattern: `babylon-vrm-core` doesn't depend on the MToon package,
 * but `BabylonVRM.update()` will tick anything in `params.materials`
 * that quacks like `{ update(dt) }`.
 */
export interface UpdatableMaterial {
  update(delta: number): void;
}

export interface BabylonVRMParameters {
  scene: Scene;
  /**
   * The Babylon `AssetContainer` returned by `LoadAssetContainerAsync`.
   * Held so callers can dispose / re-attach the VRM cleanly.
   */
  container: AssetContainer;
  /**
   * Root transform of the loaded glTF (typically `container.rootNodes[0]`).
   */
  rootNode: TransformNode;
  meta: VRMMeta | null;
  humanoid: VRMHumanoid | null;
  expressionManager: VRMExpressionManager | null;
  firstPerson: VRMFirstPerson | null;
  lookAt: VRMLookAt | null;
  /**
   * Materials whose `update(delta)` should be ticked each frame
   * (currently MToon, for UV animation). Wired up by the umbrella
   * `babylon-vrm` package; left empty when only `babylon-vrm-core`
   * is in use.
   */
  materials?: UpdatableMaterial[];
}

/**
 * The user-facing handle returned by `loadVrmAsync`. Mirrors three-vrm's
 * `VRMCore` shape; future milestones will extend it with
 * `expressionManager`, `lookAt`, `firstPerson`, etc.
 */
export class BabylonVRM {
  public readonly scene: Scene;
  public readonly container: AssetContainer;
  public readonly rootNode: TransformNode;
  public readonly meta: VRMMeta | null;
  public readonly humanoid: VRMHumanoid | null;
  public readonly expressionManager: VRMExpressionManager | null;
  public readonly firstPerson: VRMFirstPerson | null;
  public readonly lookAt: VRMLookAt | null;
  public readonly materials: UpdatableMaterial[];

  public constructor(params: BabylonVRMParameters) {
    this.scene = params.scene;
    this.container = params.container;
    this.rootNode = params.rootNode;
    this.meta = params.meta;
    this.humanoid = params.humanoid;
    this.expressionManager = params.expressionManager;
    this.firstPerson = params.firstPerson;
    this.lookAt = params.lookAt;
    this.materials = params.materials ?? [];
  }

  public get meshes(): AbstractMesh[] {
    return this.container.meshes;
  }

  /**
   * Update every VRM component. Call once per frame (typically from
   * `scene.onBeforeRenderObservable`). The `delta` parameter is unused
   * for now but reserved for future milestones (lookAt, springbone).
   */
  public update(delta: number): void {
    this.humanoid?.update();
    this.lookAt?.update(delta);
    this.expressionManager?.update();
    for (const m of this.materials) m.update(delta);
  }

  /**
   * Detach the loaded VRM from the scene and dispose every resource it
   * owns (meshes, materials, textures, transform nodes).
   */
  public dispose(): void {
    this.container.removeAllFromScene();
    this.container.dispose();
  }
}
