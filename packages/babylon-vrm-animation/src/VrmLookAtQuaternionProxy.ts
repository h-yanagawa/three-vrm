import { Quaternion } from '@babylonjs/core';
import type { VRMLookAt } from '@h-yanagawa/babylon-vrm-core';

/**
 * Adapter that converts a quaternion `Animation` into yaw/pitch
 * writes on a `VRMLookAt`. Babylon's animation runtime calls a property
 * setter named `rotationQuaternion`, so we expose that as an accessor
 * whose setter decomposes Euler (YXZ) and forwards to lookAt.
 *
 * Keep an instance per VRMLookAt; bind it as the AnimationGroup target
 * for the lookAt track.
 */
export class VrmLookAtQuaternionProxy {
  public readonly vrmLookAt: VRMLookAt;
  /** Babylon's animation runtime requires the getter to return non-undefined. */
  private readonly _q: Quaternion = new Quaternion(0, 0, 0, 1);

  public constructor(vrmLookAt: VRMLookAt) {
    this.vrmLookAt = vrmLookAt;
  }

  public get rotationQuaternion(): Quaternion {
    return this._q;
  }

  /**
   * Babylon calls this setter every frame with a reused Quaternion
   * instance. We copy out the components and decompose into yaw/pitch
   * (YXZ Euler order, matching VRMLookAt.EULER_ORDER convention).
   */
  public set rotationQuaternion(q: Quaternion) {
    this._q.copyFrom(q);

    // YXZ Euler decomposition. Babylon's Quaternion → Euler helpers
    // assume YZX or YPR order; we hand-derive YXZ.
    //
    //   q = qy * qx * qz
    //
    //   roll  (z) = atan2(2(qy*qz + qw*qx),  qw*qw - qx*qx + qy*qy - qz*qz)   // unused
    //   pitch (x) = asin (2(qw*qx - qy*qz))
    //   yaw   (y) = atan2(2(qw*qy + qx*qz),  qw*qw - qx*qx - qy*qy + qz*qz)
    //
    // Reference: en.wikipedia.org/wiki/Conversion_between_quaternions_and_Euler_angles
    const x = q.x;
    const y = q.y;
    const z = q.z;
    const w = q.w;

    const sinPitch = 2 * (w * x - y * z);
    const pitchRad = Math.abs(sinPitch) >= 1 ? (Math.sign(sinPitch) * Math.PI) / 2 : Math.asin(sinPitch);
    const yawRad = Math.atan2(2 * (w * y + x * z), w * w - x * x - y * y + z * z);

    const RAD2DEG = 180 / Math.PI;
    this.vrmLookAt.yaw = yawRad * RAD2DEG;
    this.vrmLookAt.pitch = pitchRad * RAD2DEG;
  }
}
