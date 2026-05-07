import { Vector3 } from '@babylonjs/core';
import type { Matrix } from '@babylonjs/core';
import { VRMSpringBoneColliderShape } from './VRMSpringBoneColliderShape';

const _v3Origin = new Vector3();
const _v3Normal = new Vector3();

/**
 * Plane collider — one-sided. `normal` is the plane's outward direction
 * in local space; the collider repels objects on the positive side of
 * that normal. Defined by VRMC_springBone_extended_collider.
 */
export class VRMSpringBoneColliderShapePlane extends VRMSpringBoneColliderShape {
  public readonly type = 'plane';

  public override offset?: Vector3 = new Vector3();
  public normal: Vector3 = new Vector3(0, 0, 1);

  public constructor(params?: { offset?: Vector3; normal?: Vector3 }) {
    super();
    if (params?.offset != null) this.offset = params.offset;
    if (params?.normal != null) this.normal = params.normal;
  }

  public override calculateCollision(
    colliderMatrix: Matrix,
    objectPosition: Vector3,
    objectRadius: number,
    target: Vector3,
  ): number {
    // Plane origin (already includes offset baked into colliderMatrix).
    _v3Origin.set(colliderMatrix.m[12], colliderMatrix.m[13], colliderMatrix.m[14]);

    // Transform the local-space normal by the collider's rotation.
    // `TransformNormalToRef` ignores the translation column so it
    // correctly applies just the rotation/scale part.
    Vector3.TransformNormalToRef(this.normal, colliderMatrix, _v3Normal);
    _v3Normal.normalize();

    target.copyFrom(objectPosition).subtractInPlace(_v3Origin);
    const distance = Vector3.Dot(target, _v3Normal) - objectRadius;

    target.copyFrom(_v3Normal);
    return distance;
  }
}
