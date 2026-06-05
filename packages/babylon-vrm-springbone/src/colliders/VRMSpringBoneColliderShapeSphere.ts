import { Vector3 } from '@babylonjs/core';
import type { Matrix } from '@babylonjs/core';
import { VRMSpringBoneColliderShape } from './VRMSpringBoneColliderShape';

const _v3A = new Vector3();

/**
 * Sphere collider shape — either repels objects from its surface
 * (default) or contains them inside (`inside = true`).
 *
 * Babylon counterpart of three-vrm's
 * `VRMSpringBoneColliderShapeSphere`.
 */
export class VRMSpringBoneColliderShapeSphere extends VRMSpringBoneColliderShape {
  public readonly type = 'sphere';

  public radius = 0;

  /** When true, the collider keeps the bone *inside* (containment). */
  public inside = false;

  public override offset?: Vector3 = new Vector3();

  public constructor(params?: { offset?: Vector3; radius?: number; inside?: boolean }) {
    super();
    if (params?.offset != null) this.offset = params.offset;
    if (params?.radius != null) this.radius = params.radius;
    if (params?.inside != null) this.inside = params.inside;
  }

  public override calculateCollision(
    colliderMatrix: Matrix,
    objectPosition: Vector3,
    objectRadius: number,
    target: Vector3,
  ): number {
    // Sphere center in world space (collider matrix already includes
    // any local-space `offset` baked in by the manager).
    _v3A.set(colliderMatrix.m[12], colliderMatrix.m[13], colliderMatrix.m[14]);

    target.copyFrom(objectPosition).subtractInPlace(_v3A);
    const length = target.length();

    let distance: number;
    if (this.inside) {
      distance = this.radius - objectRadius - length;
    } else {
      distance = length - objectRadius - this.radius;
    }

    if (distance < 0) {
      target.normalize();
      if (this.inside) target.scaleInPlace(-1);
    }
    return distance;
  }
}
