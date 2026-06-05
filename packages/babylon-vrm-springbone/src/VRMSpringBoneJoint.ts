import { Matrix, Quaternion, Vector3 } from '@babylonjs/core';
import type { TransformNode } from '@babylonjs/core';
import { setFromUnitVectorsToRef } from '@h-yanagawa/babylon-vrm-core';
import type { VRMSpringBoneCollider } from './colliders/VRMSpringBoneCollider';
import type { VRMSpringBoneColliderGroup } from './colliders/VRMSpringBoneColliderGroup';
import { defaultVRMSpringBoneJointSettings, type VRMSpringBoneJointSettings } from './VRMSpringBoneJointSettings';

const _v3A = new Vector3();
const _v3B = new Vector3();
const _v3BonePos = new Vector3();
const _nextTail = new Vector3();
const _quatTmp = new Quaternion();
const _matInitialLocalInv = new Matrix();
const _matWorldInitial = new Matrix();
const _matCenterInv = new Matrix();
const _matParentWorld = new Matrix();

/**
 * One node of a spring bone chain. Mirrors three-vrm's
 * `VRMSpringBoneJoint`: integrate a tail point in (optional) center
 * space with Verlet, apply stiffness toward the rest bone axis and
 * gravity, resolve colliders, then turn the resulting tail into a
 * local quaternion on the bone.
 */
export class VRMSpringBoneJoint {
  public readonly bone: TransformNode;
  public readonly child: TransformNode | null;
  public readonly settings: VRMSpringBoneJointSettings;
  public colliderGroups: VRMSpringBoneColliderGroup[];
  public center: TransformNode | null = null;

  // Captured at `setInitState`.
  private readonly _initialLocalMatrix = Matrix.Identity();
  private readonly _initialLocalRotation = new Quaternion();
  private readonly _initialLocalChildPosition = new Vector3();

  /** Center-space tail (or world-space when `center` is null). */
  private readonly _currentTail = new Vector3();
  private readonly _prevTail = new Vector3();
  private readonly _boneAxis = new Vector3();
  private _worldSpaceBoneLength = 0;

  public constructor(
    bone: TransformNode,
    child: TransformNode | null,
    settings: Partial<VRMSpringBoneJointSettings> = {},
    colliderGroups: VRMSpringBoneColliderGroup[] = [],
  ) {
    this.bone = bone;
    this.child = child;
    this.settings = { ...defaultVRMSpringBoneJointSettings(), ...settings };
    this.colliderGroups = colliderGroups;
  }

  public setInitState(): void {
    this.bone.computeWorldMatrix(true);

    // The bone's rotationQuaternion may have been left in a degenerate
    // state by an earlier loader pass (e.g. another joint chain in the
    // same VRM that already poisoned the TransformNode). If we capture
    // a NaN-tainted quaternion here it propagates into the joint's
    // `_initialLocalMatrix` permanently, which then re-poisons the TN
    // every `update()` via the `bone.rotationQuaternion = …` write.
    // Defensively snap to identity so the rest pose is well-formed.
    let q = this.bone.rotationQuaternion ?? this.bone.rotation.toQuaternion();
    if (!Number.isFinite(q.x + q.y + q.z + q.w)) {
      const fix = Quaternion.Identity();
      this.bone.rotationQuaternion = fix;
      q = fix;
    }
    Matrix.ComposeToRef(this.bone.scaling, q, this.bone.position, this._initialLocalMatrix);
    this._initialLocalRotation.copyFrom(q);

    if (this.child != null) {
      this._initialLocalChildPosition.copyFrom(this.child.position);
    } else {
      // VRM 0.0 fallback: 7 cm along the bone's local-space direction.
      const localPos = this.bone.position;
      const norm = localPos.length();
      if (norm > 1e-6) {
        this._initialLocalChildPosition.copyFrom(localPos).scaleInPlace(0.07 / norm);
      } else {
        this._initialLocalChildPosition.set(0, 0.07, 0);
      }
    }

    this._boneAxis.copyFrom(this._initialLocalChildPosition).normalize();

    Vector3.TransformCoordinatesToRef(this._initialLocalChildPosition, this.bone.getWorldMatrix(), _v3A);
    this._toCenterSpace(_v3A, this._currentTail);
    this._prevTail.copyFrom(this._currentTail);

    this.bone.getAbsolutePosition().subtractToRef(_v3A, _v3B);
    this._worldSpaceBoneLength = _v3B.length();
  }

  public reset(): void {
    this.bone.rotationQuaternion = this._initialLocalRotation.clone();
    this.bone.computeWorldMatrix(true);

    Vector3.TransformCoordinatesToRef(this._initialLocalChildPosition, this.bone.getWorldMatrix(), _v3A);
    this._toCenterSpace(_v3A, this._currentTail);
    this._prevTail.copyFrom(this._currentTail);
  }

  public update(delta: number): void {
    if (delta <= 0) return;

    this.bone.computeWorldMatrix(true);
    this._refreshWorldSpaceBoneLength();

    // Capture parentWorld once into a dedicated scratch — we mutate
    // _matInitialLocalInv later so the two cannot share storage.
    const parent = this.bone.parent as TransformNode | null;
    if (parent != null && parent.getWorldMatrix != null) {
      parent.computeWorldMatrix(true);
      _matParentWorld.copyFrom(parent.getWorldMatrix());
    } else {
      _matParentWorld.copyFrom(Matrix.IdentityReadOnly);
    }

    // worldSpaceBoneAxis: bone's rest direction expressed in world.
    // three-vrm's `transformDirection` normalizes after each multiply;
    // Babylon's TransformNormalToRef does not, so we normalize once.
    Vector3.TransformNormalToRef(this._boneAxis, this._initialLocalMatrix, _v3A);
    Vector3.TransformNormalToRef(_v3A, _matParentWorld, _v3A);
    _v3A.normalize();
    const worldSpaceBoneAxis = _v3A;

    // ─── Verlet integration ─────────────────────────────────────────
    _nextTail.copyFrom(this._currentTail);
    _v3B.copyFrom(this._currentTail).subtractInPlace(this._prevTail);
    _nextTail.addInPlace(_v3B.scaleInPlace(1 - this.settings.dragForce));

    // center-space → world-space
    if (this.center != null) {
      this.center.computeWorldMatrix(true);
      Vector3.TransformCoordinatesToRef(_nextTail, this.center.getWorldMatrix(), _nextTail);
    }

    // stiffness toward rest axis
    _v3B.copyFrom(worldSpaceBoneAxis).scaleInPlace(this.settings.stiffness * delta);
    _nextTail.addInPlace(_v3B);
    // gravity
    _v3B.copyFrom(this.settings.gravityDir).scaleInPlace(this.settings.gravityPower * delta);
    _nextTail.addInPlace(_v3B);

    // ─── Re-normalize so the tail keeps the rest bone length ───────
    _v3BonePos.copyFrom(this.bone.getAbsolutePosition());
    _nextTail.subtractInPlace(_v3BonePos);
    // Guard against `_nextTail === _v3BonePos` (length 0) and any NaN
    // that may have crept in through a degenerate parent transform —
    // either case would normalize to (0/0, …) = NaN, then propagate
    // through `setFromUnitVectorsToRef` and `bone.rotationQuaternion`
    // back into the TransformNode. Once the TN holds NaN, every
    // subsequent `Skeleton.prepare()` re-reads NaN and the GPU bone
    // texture stays poisoned for the rest of the session.
    const nextTailLen = _nextTail.length();
    if (!Number.isFinite(nextTailLen) || nextTailLen < 1e-12) return;
    _nextTail.scaleInPlace(this._worldSpaceBoneLength / nextTailLen).addInPlace(_v3BonePos);

    // ─── Collision ──────────────────────────────────────────────────
    this._collide(_nextTail, _v3BonePos);

    // ─── Roll history forward; store back in center space ──────────
    this._prevTail.copyFrom(this._currentTail);
    this._toCenterSpace(_nextTail, this._currentTail);

    // ─── Build new local quaternion ────────────────────────────────
    // We want a matrix that, applied to a world tail, returns the
    // tail in the bone's rest-local frame. In math terms (column
    // vectors) that is `(parentWorld * restLocal)^-1`. Babylon uses
    // the row-vector / row-major convention: `A.multiplyToRef(B, dst)`
    // produces `dst = A * B` in row-major math, so for row vectors,
    // applying first restLocal then parentWorld means
    // `restLocal * parentWorld`. (`parent.multiplyToRef(local, ...)`
    // would silently compose the operations in the wrong order — the
    // M5 spring-bone drift bug had its origin here.)
    // Distinct matrix scratches because Babylon's `invertToRef`
    // shortcut path can stall when src and dst share storage.
    this._initialLocalMatrix.multiplyToRef(_matParentWorld, _matWorldInitial);
    _matWorldInitial.invertToRef(_matInitialLocalInv);
    // Use TransformCoordinates (full affine) to match three-vrm's
    // `applyMatrix4` exactly — it accounts for the translation column.
    _v3B.copyFrom(_nextTail);
    Vector3.TransformCoordinatesToRef(_v3B, _matInitialLocalInv, _v3B);
    const localTailLen = _v3B.length();
    // Same NaN/zero-length guard as above — this is the second of two
    // normalizations whose denominator can hit zero on degenerate
    // joints (e.g. constraint-helper bones whose immediate child is
    // co-located after the inverse transform).
    if (!Number.isFinite(localTailLen) || localTailLen < 1e-12) return;
    _v3B.scaleInPlace(1 / localTailLen);

    setFromUnitVectorsToRef(this._boneAxis, _v3B, _quatTmp);
    this._initialLocalRotation.multiplyToRef(_quatTmp, _quatTmp);
    this.bone.rotationQuaternion = _quatTmp.clone();

    this.bone.computeWorldMatrix(true);
  }

  // ───────────────────────────── helpers ────────────────────────────

  private _refreshWorldSpaceBoneLength(): void {
    if (this.child != null) {
      this.child.computeWorldMatrix(true);
      this.bone.getAbsolutePosition().subtractToRef(this.child.getAbsolutePosition(), _v3A);
      this._worldSpaceBoneLength = _v3A.length();
    }
  }

  private _toCenterSpace(world: Vector3, out: Vector3): void {
    if (this.center == null) {
      out.copyFrom(world);
      return;
    }
    this.center.computeWorldMatrix(true);
    this.center.getWorldMatrix().invertToRef(_matCenterInv);
    Vector3.TransformCoordinatesToRef(world, _matCenterInv, out);
  }

  private _collide(tail: Vector3, bonePos: Vector3): void {
    for (const group of this.colliderGroups) {
      for (const collider of group.colliders) {
        this._collideOne(collider, tail, bonePos);
      }
    }
  }

  private _collideOne(collider: VRMSpringBoneCollider, tail: Vector3, bonePos: Vector3): void {
    collider.updateColliderMatrix();
    const dist = collider.shape.calculateCollision(collider.colliderMatrix, tail, this.settings.hitRadius, _v3A);
    if (dist >= 0) return;

    tail.addInPlace(_v3A.scaleInPlace(-dist));
    tail.subtractInPlace(bonePos).normalize().scaleInPlace(this._worldSpaceBoneLength).addInPlace(bonePos);
  }
}
