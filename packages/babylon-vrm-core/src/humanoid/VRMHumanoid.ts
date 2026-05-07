import type { Scene, TransformNode } from '@babylonjs/core';
import type { VRMHumanBone } from './VRMHumanBone';
import type { VRMHumanBones } from './VRMHumanBones';
import type { VRMHumanBoneName } from './VRMHumanBoneName';
import type { VRMPose } from './VRMPose';
import { VRMRig } from './VRMRig';
import { VRMHumanoidRig } from './VRMHumanoidRig';

/**
 * A class represents a humanoid of a VRM.
 *
 * Holds two parallel rigs:
 *  - `_rawHumanBones`: pointers to the actual glTF skeleton TransformNodes.
 *  - `_normalizedHumanBones`: a parallel rig built such that each bone's
 *    local position is its world-space offset from its parent in the raw
 *    rig at construction time. This makes the rig orientation-neutral so
 *    animations can be re-targeted between models.
 *
 * Call `update()` once per frame to copy normalized bone rotations back
 * into the raw rig (assuming `autoUpdateHumanBones` is true).
 */
export class VRMHumanoid {
  public autoUpdateHumanBones: boolean;
  private _rawHumanBones: VRMRig;
  private _normalizedHumanBones: VRMHumanoidRig;

  public get rawRestPose(): VRMPose {
    return this._rawHumanBones.restPose;
  }

  public get normalizedRestPose(): VRMPose {
    return this._normalizedHumanBones.restPose;
  }

  public get humanBones(): VRMHumanBones {
    return this._rawHumanBones.humanBones;
  }

  public get rawHumanBones(): VRMHumanBones {
    return this._rawHumanBones.humanBones;
  }

  public get normalizedHumanBones(): VRMHumanBones {
    return this._normalizedHumanBones.humanBones;
  }

  public get normalizedHumanBonesRoot(): TransformNode {
    return this._normalizedHumanBones.root;
  }

  /**
   * @param humanBones — bones already linked to TransformNodes by the
   *   glTF loader.
   * @param scene — needed to construct the normalized rig's
   *   TransformNode tree.
   * @param options.autoUpdateHumanBones — defaults to `true`.
   */
  public constructor(humanBones: VRMHumanBones, scene: Scene, options?: { autoUpdateHumanBones?: boolean }) {
    this.autoUpdateHumanBones = options?.autoUpdateHumanBones ?? true;
    this._rawHumanBones = new VRMRig(humanBones);
    this._normalizedHumanBones = new VRMHumanoidRig(this._rawHumanBones, scene);
  }

  public getRawAbsolutePose(): VRMPose {
    return this._rawHumanBones.getAbsolutePose();
  }

  public getNormalizedAbsolutePose(): VRMPose {
    return this._normalizedHumanBones.getAbsolutePose();
  }

  public getRawPose(): VRMPose {
    return this._rawHumanBones.getPose();
  }

  public getNormalizedPose(): VRMPose {
    return this._normalizedHumanBones.getPose();
  }

  public setRawPose(poseObject: VRMPose): void {
    return this._rawHumanBones.setPose(poseObject);
  }

  public setNormalizedPose(poseObject: VRMPose): void {
    return this._normalizedHumanBones.setPose(poseObject);
  }

  public resetRawPose(): void {
    return this._rawHumanBones.resetPose();
  }

  public resetNormalizedPose(): void {
    return this._normalizedHumanBones.resetPose();
  }

  public getRawBone(name: VRMHumanBoneName): VRMHumanBone | undefined {
    return this._rawHumanBones.getBone(name);
  }

  public getNormalizedBone(name: VRMHumanBoneName): VRMHumanBone | undefined {
    return this._normalizedHumanBones.getBone(name);
  }

  public getRawBoneNode(name: VRMHumanBoneName): TransformNode | null {
    return this._rawHumanBones.getBoneNode(name);
  }

  public getNormalizedBoneNode(name: VRMHumanBoneName): TransformNode | null {
    return this._normalizedHumanBones.getBoneNode(name);
  }

  /**
   * Update the humanoid component. If `autoUpdateHumanBones` is `true`,
   * transfers the pose of normalized human bones to raw human bones.
   */
  public update(): void {
    if (this.autoUpdateHumanBones) {
      this._normalizedHumanBones.update();
    }
  }
}
