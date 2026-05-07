import { Vector3 } from '@babylonjs/core';
import type { Matrix } from '@babylonjs/core';
import { VRMSpringBoneColliderShape } from './VRMSpringBoneColliderShape';

const _head = new Vector3();
const _tail = new Vector3();
const _v3A = new Vector3();
const _v3B = new Vector3();

/**
 * Capsule collider shape (cylinder with hemispherical caps), defined
 * by an `offset` (head end) and a `tail` end in collider-local space.
 */
export class VRMSpringBoneColliderShapeCapsule extends VRMSpringBoneColliderShape {
  public readonly type = 'capsule';

  public radius = 0;
  public inside = false;
  public override offset?: Vector3 = new Vector3();
  public tail: Vector3 = new Vector3();

  public constructor(params?: { offset?: Vector3; tail?: Vector3; radius?: number; inside?: boolean }) {
    super();
    if (params?.offset != null) this.offset = params.offset;
    if (params?.tail != null) this.tail = params.tail;
    if (params?.radius != null) this.radius = params.radius;
    if (params?.inside != null) this.inside = params.inside;
  }

  public override calculateCollision(
    colliderMatrix: Matrix,
    objectPosition: Vector3,
    objectRadius: number,
    target: Vector3,
  ): number {
    // colliderMatrix already includes the offset (head). Head is its
    // translation; we transform the local-space tail explicitly.
    _head.set(colliderMatrix.m[12], colliderMatrix.m[13], colliderMatrix.m[14]);

    // Tail in world space.
    Vector3.TransformCoordinatesToRef(this.tail, colliderMatrix, _tail);

    // axis = tail - head
    _v3B.copyFrom(_tail).subtractInPlace(_head);
    target.copyFrom(objectPosition).subtractInPlace(_head);

    const dot = Vector3.Dot(_v3B, target);
    const lengthSqCapsule = _v3B.lengthSquared();

    if (dot <= 0) {
      // closest to head; target already = object - head
    } else if (dot >= lengthSqCapsule) {
      // closest to tail
      target.copyFrom(objectPosition).subtractInPlace(_tail);
    } else {
      // closest to a point on the shaft: project axis component
      _v3A.copyFrom(_v3B).scaleInPlace(dot / lengthSqCapsule);
      target.subtractInPlace(_v3A);
    }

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
