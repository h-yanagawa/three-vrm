import { Quaternion, Tools, Vector3 } from '@babylonjs/core';
import type { TransformNode } from '@babylonjs/core';
import type { VRMHumanoid } from '../humanoid/VRMHumanoid';
import type { VRMLookAtApplier } from './VRMLookAtApplier';
import { VRMLookAtRangeMap } from './VRMLookAtRangeMap';
import { calcAzimuthAltitude } from './utils/calcAzimuthAltitude';

const _eulerEye = new Vector3();
const _quatA = new Quaternion();
const _quatB = new Quaternion();

const DEG2RAD = Math.PI / 180;

/**
 * Bone-driven look-at: rotates the leftEye / rightEye humanoid bones to
 * point toward the target.
 *
 * Babylon counterpart of three-vrm's `VRMLookAtBoneApplier`. Operates
 * on the **normalized rig** so the resulting rotations propagate
 * through `VRMHumanoidRig.update()` to the raw bones.
 *
 * The conjugate-sandwich pattern (`B * A * B^-1`) follows three-vrm
 * exactly — it expresses the eye rotation in the head bone's
 * face-front orientation rather than the eye's local frame.
 */
export class VRMLookAtBoneApplier implements VRMLookAtApplier {
  public readonly humanoid: VRMHumanoid;

  public rangeMapHorizontalInner: VRMLookAtRangeMap;
  public rangeMapHorizontalOuter: VRMLookAtRangeMap;
  public rangeMapVerticalDown: VRMLookAtRangeMap;
  public rangeMapVerticalUp: VRMLookAtRangeMap;

  public faceFront: Vector3 = new Vector3(0, 0, 1);

  public constructor(
    humanoid: VRMHumanoid,
    rangeMapHorizontalInner: VRMLookAtRangeMap,
    rangeMapHorizontalOuter: VRMLookAtRangeMap,
    rangeMapVerticalDown: VRMLookAtRangeMap,
    rangeMapVerticalUp: VRMLookAtRangeMap,
  ) {
    this.humanoid = humanoid;
    this.rangeMapHorizontalInner = rangeMapHorizontalInner;
    this.rangeMapHorizontalOuter = rangeMapHorizontalOuter;
    this.rangeMapVerticalDown = rangeMapVerticalDown;
    this.rangeMapVerticalUp = rangeMapVerticalUp;
  }

  public applyYawPitch(yaw: number, pitch: number): void {
    this._applyForEye('leftEye', yaw, pitch, /* mirrorYaw */ false);
    this._applyForEye('rightEye', yaw, pitch, /* mirrorYaw */ true);
  }

  private _applyForEye(boneName: 'leftEye' | 'rightEye', yaw: number, pitch: number, mirrorYaw: boolean): void {
    const eyeNode: TransformNode | null = this.humanoid.getNormalizedBoneNode(boneName);
    if (eyeNode == null) return;

    // Pitch: vertical-up for positive, vertical-down for negative.
    if (pitch < 0) {
      _eulerEye.x = -DEG2RAD * this.rangeMapVerticalDown.map(-pitch);
    } else {
      _eulerEye.x = DEG2RAD * this.rangeMapVerticalUp.map(pitch);
    }

    // Yaw: inner/outer maps depending on which eye and direction.
    // For the right eye we mirror because "inner" for one eye is the
    // opposite direction for the other.
    const yawSigned = mirrorYaw ? -yaw : yaw;
    if (yawSigned < 0) {
      _eulerEye.y = -DEG2RAD * this.rangeMapHorizontalInner.map(-yawSigned);
    } else {
      _eulerEye.y = DEG2RAD * this.rangeMapHorizontalOuter.map(yawSigned);
    }
    _eulerEye.z = 0;

    if (mirrorYaw) {
      _eulerEye.y = -_eulerEye.y;
    }

    // Babylon Quaternion.RotationYawPitchRoll uses (yaw=Y, pitch=X, roll=Z)
    // which is YXZ intrinsic — matches three-vrm's `EULER_ORDER = 'YXZ'`.
    Quaternion.RotationYawPitchRollToRef(_eulerEye.y, _eulerEye.x, 0, _quatA);

    // Conjugate sandwich: rotate `_quatA` into the face-front basis so
    // the look angles are interpreted relative to the head's forward,
    // not the eye bone's local axes.
    this._buildFaceFrontQuat(_quatB);
    // result = _quatB * _quatA * _quatB^-1
    const result = eyeNode.rotationQuaternion ?? new Quaternion();
    _quatA.multiplyToRef(_quatB.clone().conjugateInPlace(), result); // result = _quatA * _quatB^-1
    _quatB.multiplyToRef(result, result); // result = _quatB * (above)
    eyeNode.rotationQuaternion = result;
  }

  /**
   * Build the quaternion that rotates +Z onto `faceFront`. For the
   * standard VRM 1.0 forward (`+Z`) this is identity.
   */
  private _buildFaceFrontQuat(out: Quaternion): Quaternion {
    if (
      Math.abs(this.faceFront.z - 1) < 1e-6 &&
      Math.abs(this.faceFront.x) < 1e-6 &&
      Math.abs(this.faceFront.y) < 1e-6
    ) {
      out.copyFromFloats(0, 0, 0, 1);
      return out;
    }
    const [azimuth, altitude] = calcAzimuthAltitude(this.faceFront);
    Quaternion.FromEulerAnglesToRef(altitude, 0.5 * Math.PI + azimuth, 0, out);
    return out;
  }

  // Re-export DEG2RAD for testing and possible external reuse.
  public static degToRad(deg: number): number {
    return Tools.ToRadians(deg);
  }
}
