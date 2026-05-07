import { Quaternion, Vector3 } from '@babylonjs/core';
import type { TransformNode } from '@babylonjs/core';
import { setFromUnitVectorsToRef } from '@h-yanagawa/babylon-vrm-core';
import { VRMNodeConstraint } from './VRMNodeConstraint';
import { decomposePosition } from './utils/decomposePosition';
import { decomposeRotation } from './utils/decomposeRotation';

const _quatA = new Quaternion();
const _quatB = new Quaternion();
const _quatC = new Quaternion();
const _v3A = new Vector3();
const _v3B = new Vector3();
const _v3C = new Vector3();

/** VRMC_node_constraint `aimAxis` enum value. */
export type VRMAimAxis = 'PositiveX' | 'NegativeX' | 'PositiveY' | 'NegativeY' | 'PositiveZ' | 'NegativeZ';

/**
 * Aim constraint — rotates the destination so that its chosen local
 * axis points at the source's world position.
 *
 * Babylon counterpart of three-vrm's `VRMAimConstraint`. Mirrors the
 * algorithm verbatim; only the quaternion-multiplication ordering
 * differs (Babylon's `multiplyToRef(a, b, dst)` produces `dst = a*b`
 * which is the inverse of three's in-place `q.multiply(arg)`).
 */
export class VRMAimConstraint extends VRMNodeConstraint {
  private _aimAxis: VRMAimAxis = 'PositiveX';
  private readonly _v3AimAxis = new Vector3(1, 0, 0);
  private readonly _dstRestQuat = new Quaternion();

  public get aimAxis(): VRMAimAxis {
    return this._aimAxis;
  }
  public set aimAxis(value: VRMAimAxis) {
    this._aimAxis = value;
    this._updateAimAxisVector();
  }

  public get dependencies(): Set<TransformNode> {
    const set = new Set<TransformNode>();
    set.add(this.source);
    const parent = this.destination.parent;
    if (parent != null && (parent as TransformNode).getWorldMatrix != null) {
      set.add(parent as TransformNode);
    }
    return set;
  }

  public setInitState(): void {
    const q = this.destination.rotationQuaternion ?? this.destination.rotation.toQuaternion();
    this._dstRestQuat.copyFrom(q);
  }

  public update(): void {
    this.destination.computeWorldMatrix(true);
    this.source.computeWorldMatrix(true);

    // Destination parent's world rotation, and its inverse.
    const parent = this.destination.parent as TransformNode | null;
    if (parent != null && parent.getWorldMatrix != null) {
      decomposeRotation(parent.getWorldMatrix(), _quatA);
    } else {
      _quatA.copyFromFloats(0, 0, 0, 1);
    }
    _quatB.copyFrom(_quatA);
    _quatB.conjugateInPlace(); // _quatB = parent^-1

    // a0 = aimAxis applied by (rest * parentWorld), expressed in world.
    //
    // three-vrm: `_v3A.copy(_v3AimAxis).applyQuaternion(_dstRestQuat).applyQuaternion(parentWorldQuat)`
    _v3A.copyFrom(this._v3AimAxis);
    _v3A.rotateByQuaternionToRef(this._dstRestQuat, _v3A);
    _v3A.rotateByQuaternionToRef(_quatA, _v3A);

    // a1 = direction from destination to source in world space.
    decomposePosition(this.source.getWorldMatrix(), _v3B);
    decomposePosition(this.destination.getWorldMatrix(), _v3C);
    _v3B.subtractInPlace(_v3C).normalize();

    // targetQuat = parent^-1 * fromTo(a0, a1) * parentWorld * dstRest
    setFromUnitVectorsToRef(_v3A, _v3B, _quatC); // fromTo
    // _quatC = parent^-1 * _quatC
    _quatB.multiplyToRef(_quatC, _quatC);
    // _quatC = _quatC * parentWorld
    _quatC.multiplyInPlace(_quatA);
    // _quatC = _quatC * restDst
    _quatC.multiplyInPlace(this._dstRestQuat);

    // destination.q = slerp(restDst, targetQuat, weight)
    const out = this.destination.rotationQuaternion ?? new Quaternion();
    Quaternion.SlerpToRef(this._dstRestQuat, _quatC, this.weight, out);
    this.destination.rotationQuaternion = out;
  }

  private _updateAimAxisVector(): void {
    switch (this._aimAxis) {
      case 'PositiveX':
        this._v3AimAxis.set(1, 0, 0);
        break;
      case 'NegativeX':
        this._v3AimAxis.set(-1, 0, 0);
        break;
      case 'PositiveY':
        this._v3AimAxis.set(0, 1, 0);
        break;
      case 'NegativeY':
        this._v3AimAxis.set(0, -1, 0);
        break;
      case 'PositiveZ':
        this._v3AimAxis.set(0, 0, 1);
        break;
      case 'NegativeZ':
        this._v3AimAxis.set(0, 0, -1);
        break;
    }
  }
}
