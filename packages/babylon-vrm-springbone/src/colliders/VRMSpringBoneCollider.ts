import { Matrix } from '@babylonjs/core';
import type { TransformNode } from '@babylonjs/core';
import type { VRMSpringBoneColliderShape } from './VRMSpringBoneColliderShape';

/**
 * Pairs a `TransformNode` with a collider shape. The
 * `colliderMatrix` is updated each frame from `node.getWorldMatrix()`
 * with the shape's local-space `offset` baked in.
 */
export class VRMSpringBoneCollider {
  public readonly node: TransformNode;
  public readonly shape: VRMSpringBoneColliderShape;
  public readonly colliderMatrix = Matrix.Identity();

  public constructor(node: TransformNode, shape: VRMSpringBoneColliderShape) {
    this.node = node;
    this.shape = shape;
  }

  /**
   * Refresh `colliderMatrix` to match the node's current world
   * transform plus the shape's `offset`.
   *
   * three-vrm computes this manually via direct element math; we use
   * Babylon's `Matrix.TranslationToRef` then multiply, since
   * Babylon's `Matrix.m` is read-only in newer versions.
   */
  public updateColliderMatrix(): void {
    this.node.computeWorldMatrix(true);
    const world = this.node.getWorldMatrix();

    if (this.shape.offset != null) {
      const o = this.shape.offset;
      // three-vrm bakes the offset in the node's *local* space,
      // i.e. `colliderMatrix = world * Translation(offset)`. In
      // Babylon `a.multiplyToRef(b, dst) ⇒ dst = a*b`, so we put
      // `world` on the left.
      Matrix.TranslationToRef(o.x, o.y, o.z, this.colliderMatrix);
      world.multiplyToRef(this.colliderMatrix, this.colliderMatrix);
    } else {
      this.colliderMatrix.copyFrom(world);
    }
  }
}
