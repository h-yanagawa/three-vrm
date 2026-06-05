import { Quaternion } from '@babylonjs/core';
import type { TransformNode } from '@babylonjs/core';
import { VRMNodeConstraint } from './VRMNodeConstraint';

const _quatA = new Quaternion();
const _quatB = new Quaternion();

/**
 * Rotation constraint — relays the source's delta rotation (since the
 * rest pose) onto the destination's rest pose.
 *
 * Babylon counterpart of three-vrm's `VRMRotationConstraint`.
 */
export class VRMRotationConstraint extends VRMNodeConstraint {
  private readonly _dstRestQuat = new Quaternion();
  private readonly _invSrcRestQuat = new Quaternion();

  public get dependencies(): Set<TransformNode> {
    return new Set([this.source]);
  }

  public setInitState(): void {
    const dst = this.destination.rotationQuaternion ?? this.destination.rotation.toQuaternion();
    this._dstRestQuat.copyFrom(dst);

    const src = this.source.rotationQuaternion ?? this.source.rotation.toQuaternion();
    this._invSrcRestQuat.copyFrom(src);
    this._invSrcRestQuat.conjugateInPlace();
  }

  public update(): void {
    const srcQ = this.source.rotationQuaternion ?? this.source.rotation.toQuaternion();

    // srcDelta = invRestSrc * curSrc
    this._invSrcRestQuat.multiplyToRef(srcQ, _quatA);

    // targetQuat = restDst * srcDelta
    this._dstRestQuat.multiplyToRef(_quatA, _quatB);

    // destination.q = slerp(restDst, targetQuat, weight)
    const out = this.destination.rotationQuaternion ?? new Quaternion();
    Quaternion.SlerpToRef(this._dstRestQuat, _quatB, this.weight, out);
    this.destination.rotationQuaternion = out;
  }
}
