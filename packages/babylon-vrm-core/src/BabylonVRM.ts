import type { AbstractMesh, AssetContainer, Scene, TransformNode } from '@babylonjs/core';
import type { VRMExpressionManager } from './expressions/VRMExpressionManager';
import type { VRMFirstPerson } from './firstPerson/VRMFirstPerson';
import type { VRMHumanoid } from './humanoid/VRMHumanoid';
import type { VRMLookAt } from './lookAt/VRMLookAt';
import type { VRMMeta } from './meta/VRMMeta';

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

  public constructor(params: BabylonVRMParameters) {
    this.scene = params.scene;
    this.container = params.container;
    this.rootNode = params.rootNode;
    this.meta = params.meta;
    this.humanoid = params.humanoid;
    this.expressionManager = params.expressionManager;
    this.firstPerson = params.firstPerson;
    this.lookAt = params.lookAt;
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
