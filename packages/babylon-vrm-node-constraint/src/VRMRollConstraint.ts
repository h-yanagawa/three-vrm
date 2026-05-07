import { Quaternion, Vector3 } from '@babylonjs/core';
import type { TransformNode } from '@babylonjs/core';
import { setFromUnitVectorsToRef } from '@h-yanagawa/babylon-vrm-core';
import { VRMNodeConstraint } from './VRMNodeConstraint';

const _quatA = new Quaternion();
const _quatB = new Quaternion();
const _v3A = new Vector3();

/** VRMC_node_constraint `rollAxis` enum value. */
export type VRMRollAxis = 'X' | 'Y' | 'Z';

/**
 * Roll constraint — extracts the roll-axis component of the source's
 * delta rotation and applies that to the destination.
 *
 * Babylon counterpart of three-vrm's `VRMRollConstraint`. Uses the
 * swing-twist trick: rotate the roll axis by the delta, then build a
 * "from-to" quaternion that cancels the swing, leaving only the roll.
 */
export class VRMRollConstraint extends VRMNodeConstraint {
  private _rollAxis: VRMRollAxis = 'X';
  private readonly _v3RollAxis = new Vector3(1, 0, 0);

  private readonly _dstRestQuat = new Quaternion();
  private readonly _invDstRestQuat = new Quaternion();
  /** Precomputed `invSrcRest * dstRest`, used in `update`. */
  private readonly _invSrcRestQuatMulDstRestQuat = new Quaternion();

  public get rollAxis(): VRMRollAxis {
    return this._rollAxis;
  }
  public set rollAxis(value: VRMRollAxis) {
    this._rollAxis = value;
    this._updateRollAxisVector();
  }

  public get dependencies(): Set<TransformNode> {
    return new Set([this.source]);
  }

  public setInitState(): void {
    const dst = this.destination.rotationQuaternion ?? this.destination.rotation.toQuaternion();
    this._dstRestQuat.copyFrom(dst);
    this._invDstRestQuat.copyFrom(this._dstRestQuat).conjugateInPlace();

    const src = this.source.rotationQuaternion ?? this.source.rotation.toQuaternion();
    this._invSrcRestQuatMulDstRestQuat.copyFrom(src);
    this._invSrcRestQuatMulDstRestQuat.conjugateInPlace();
    this._invSrcRestQuatMulDstRestQuat.multiplyInPlace(this._dstRestQuat);
  }

  public update(): void {
    const srcQ = this.source.rotationQuaternion ?? this.source.rotation.toQuaternion();

    // quatDelta = invDstRest * curSrc * (invSrcRest * dstRest)
    //           = invDstRest * (curSrc * invSrcRest * dstRest)
    // three-vrm: _quatA.copy(_invDstRestQuat).multiply(srcQ).multiply(_invSrcRestQuatMulDstRestQuat)
    this._invDstRestQuat.multiplyToRef(srcQ, _quatA);
    _quatA.multiplyInPlace(this._invSrcRestQuatMulDstRestQuat);

    // n1 = rollAxis rotated by quatDelta (its image after the delta).
    this._v3RollAxis.rotateByQuaternionToRef(_quatA, _v3A);

    // quatFromTo = rotation that brings n1 back to rollAxis (cancels swing).
    setFromUnitVectorsToRef(_v3A, this._v3RollAxis, _quatB);

    // targetQuat = (quatFromTo * dstRest) * delta
    // three-vrm: quatFromTo.premultiply(_dstRestQuat).multiply(quatDelta)
    //   premultiply means: _quatB = _dstRestQuat * _quatB
    this._dstRestQuat.multiplyToRef(_quatB, _quatB);
    _quatB.multiplyInPlace(_quatA);

    const out = this.destination.rotationQuaternion ?? new Quaternion();
    Quaternion.SlerpToRef(this._dstRestQuat, _quatB, this.weight, out);
    this.destination.rotationQuaternion = out;
  }

  private _updateRollAxisVector(): void {
    switch (this._rollAxis) {
      case 'X':
        this._v3RollAxis.set(1, 0, 0);
        break;
      case 'Y':
        this._v3RollAxis.set(0, 1, 0);
        break;
      case 'Z':
        this._v3RollAxis.set(0, 0, 1);
        break;
    }
  }
}
