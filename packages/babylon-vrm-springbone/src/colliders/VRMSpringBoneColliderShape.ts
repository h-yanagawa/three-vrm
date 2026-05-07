import type { Matrix, Vector3 } from '@babylonjs/core';

/**
 * Base contract for spring-bone collider shapes.
 *
 * Babylon counterpart of three-vrm's `VRMSpringBoneColliderShape`. The
 * `calculateCollision` method returns a signed distance: negative
 * means the bone tail is inside the collider's exclusion zone, in
 * which case `target` carries the unit normal pushing the tail back
 * out of the collider.
 */
export abstract class VRMSpringBoneColliderShape {
  public abstract readonly type: string;

  /** Optional local-space offset on the collider node. */
  public offset?: Vector3;

  public abstract calculateCollision(
    colliderMatrix: Matrix,
    objectPosition: Vector3,
    objectRadius: number,
    target: Vector3,
  ): number;
}
