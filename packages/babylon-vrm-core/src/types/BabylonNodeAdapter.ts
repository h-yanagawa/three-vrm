import { Matrix } from '@babylonjs/core';
import type { Quaternion, TransformNode, Vector3 } from '@babylonjs/core';
import type { IVrmNode } from './IVrmNode';

/**
 * Wraps a Babylon `TransformNode` as an {@link IVrmNode}.
 *
 * Most VRM math layers consume `IVrmNode` directly, so this adapter is
 * only needed at the boundary where a Babylon scene-graph node enters
 * the system (e.g. when the glTF loader resolves a VRM humanoid bone).
 *
 * The adapter caches the parent wrapper so identity comparisons
 * (`a.parent === b.parent`) hold across calls.
 */
export class BabylonNodeAdapter implements IVrmNode {
  public readonly node: TransformNode;
  private _parentAdapter: BabylonNodeAdapter | null | undefined = undefined;

  public constructor(node: TransformNode) {
    this.node = node;
  }

  public get position(): Vector3 {
    return this.node.position;
  }

  public get rotationQuaternion(): Quaternion {
    if (!this.node.rotationQuaternion) {
      // Babylon falls back to Euler `rotation` when `rotationQuaternion`
      // is null; VRM always wants a quaternion, so synthesize one.
      this.node.rotationQuaternion = this.node.rotation.toQuaternion();
    }
    return this.node.rotationQuaternion;
  }

  public set rotationQuaternion(q: Quaternion) {
    this.node.rotationQuaternion = q;
  }

  public get scaling(): Vector3 {
    return this.node.scaling;
  }

  public get parent(): IVrmNode | null {
    if (this._parentAdapter === undefined) {
      const parent = this.node.parent;
      this._parentAdapter =
        parent && (parent as TransformNode).getWorldMatrix ? new BabylonNodeAdapter(parent as TransformNode) : null;
    }
    return this._parentAdapter;
  }

  public getLocalMatrix(): Matrix {
    // Babylon TransformNode does not expose its cached local matrix
    // through public API, so compose one fresh from the public TRS.
    // Cheap enough for VRM update cadences; revisit if profiling shows
    // it as a hotspot.
    return Matrix.Compose(this.node.scaling, this.rotationQuaternion, this.node.position);
  }

  public getWorldMatrix(): Matrix {
    return this.node.getWorldMatrix();
  }

  public computeWorldMatrix(force: boolean): Matrix {
    return this.node.computeWorldMatrix(force);
  }
}
