import { Quaternion, Vector3 } from '@babylonjs/core';
import type { TransformNode } from '@babylonjs/core';
import type { VRMHumanoid } from '../humanoid/VRMHumanoid';
import type { VRMLookAtApplier } from './VRMLookAtApplier';
import { calcAzimuthAltitude } from './utils/calcAzimuthAltitude';
import { getWorldQuaternionLite } from './utils/getWorldQuaternionLite';
import { sanitizeAngle } from './utils/sanitizeAngle';

const _v3A = new Vector3();
const _quatA = new Quaternion();
const _quatHeadInv = new Quaternion();

const RAD2DEG = 180 / Math.PI;

/**
 * Tracks a VRM avatar's eye direction toward a target.
 *
 * Babylon counterpart of three-vrm's `VRMLookAt`. Holds the yaw/pitch
 * state in degrees and delegates the actual model manipulation to a
 * pluggable {@link VRMLookAtApplier}.
 *
 * Call `update(delta)` once per frame after the humanoid is updated.
 */
export class VRMLookAt {
  public humanoid: VRMHumanoid;
  public applier: VRMLookAtApplier;

  /** Local-space offset from the head bone to the eye origin. */
  public offsetFromHeadBone: Vector3 = new Vector3(0, 0.06, 0);

  /** When true, automatically chases `target` each frame. */
  public autoUpdate = true;

  /** Optional `TransformNode` whose world position is the look target. */
  public target: TransformNode | null = null;

  /**
   * Avatar's forward direction in head-local space. VRM 1.0 uses `+Z`,
   * VRM 0.0 uses `-Z` — the loader sets the right one for you.
   */
  public faceFront: Vector3 = new Vector3(0, 0, 1);

  private _yaw = 0;
  private _pitch = 0;
  private _needsUpdate = true;

  /**
   * Captured at construction. `lookAt(position)` re-expresses the
   * target relative to this rest pose.
   */
  private readonly _restHeadWorldQuaternion: Quaternion;

  public constructor(humanoid: VRMHumanoid, applier: VRMLookAtApplier) {
    this.humanoid = humanoid;
    this.applier = applier;

    const head = this.humanoid.getRawBoneNode('head');
    this._restHeadWorldQuaternion = new Quaternion();
    if (head != null) {
      head.computeWorldMatrix(true);
      getWorldQuaternionLite(head, this._restHeadWorldQuaternion);
    }
  }

  public get yaw(): number {
    return this._yaw;
  }
  public set yaw(value: number) {
    this._yaw = value;
    this._needsUpdate = true;
  }

  public get pitch(): number {
    return this._pitch;
  }
  public set pitch(value: number) {
    this._pitch = value;
    this._needsUpdate = true;
  }

  /**
   * Recompute and apply yaw/pitch. Should be called every frame from
   * `BabylonVRM.update`.
   */
  public update(delta: number): void {
    void delta;
    if (this.autoUpdate && this.target != null) {
      const targetWorldPos = this.target.getAbsolutePosition();
      this.lookAt(targetWorldPos);
    }
    if (this._needsUpdate) {
      this.applier.applyYawPitch(this._yaw, this._pitch);
      this._needsUpdate = false;
    }
  }

  /**
   * Solve yaw/pitch given a world-space target position. Mirrors
   * three-vrm's algorithm.
   */
  public lookAt(positionWorld: Vector3): void {
    const head = this.humanoid.getRawBoneNode('head');
    if (head == null) return;

    head.computeWorldMatrix(true);

    // headRotDiffInv = restHeadWorld * (currentHeadWorld)^-1
    getWorldQuaternionLite(head, _quatA);
    _quatA.conjugateInPlace(); // (currentHeadWorld)^-1
    this._restHeadWorldQuaternion.multiplyToRef(_quatA, _quatHeadInv);

    // headPos in world
    const headWorldPos = _v3A.copyFrom(head.getAbsolutePosition());
    // dir = (target - headPos), then rotate into head's rest-local space
    const dx = positionWorld.x - headWorldPos.x;
    const dy = positionWorld.y - headWorldPos.y;
    const dz = positionWorld.z - headWorldPos.z;
    _v3A.set(dx, dy, dz);
    _v3A.normalize();
    _v3A.rotateByQuaternionToRef(_quatHeadInv, _v3A);

    const [azimuthFrom, altitudeFrom] = calcAzimuthAltitude(this.faceFront);
    const [azimuthTo, altitudeTo] = calcAzimuthAltitude(_v3A);
    const yawRad = sanitizeAngle(azimuthTo - azimuthFrom);
    // three-vrm note: spinning the X axis CCW makes the face look up,
    // so the pitch sign is inverted from naive (altitudeTo - from).
    const pitchRad = sanitizeAngle(altitudeFrom - altitudeTo);

    this._yaw = RAD2DEG * yawRad;
    this._pitch = RAD2DEG * pitchRad;
    this._needsUpdate = true;
  }
}
