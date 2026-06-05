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
      // i.e. (column-vector convention) `colliderMatrix = world * Translation(offset)`.
      // Babylon uses the row-vector / row-major convention where
      // `A.multiplyToRef(B, dst) ⇒ dst = A * B` and applying that to
      // a row vector v gives `v * A * B` (apply A first, then B).
      // To get "first translate by offset (in local frame), then move
      // out to world", we want `Translation * world` — i.e.,
      // Translation on the left of `multiplyToRef`.
      Matrix.TranslationToRef(o.x, o.y, o.z, this.colliderMatrix);
      this.colliderMatrix.multiplyToRef(world, this.colliderMatrix);
    } else {
      this.colliderMatrix.copyFrom(world);
    }
  }
}
