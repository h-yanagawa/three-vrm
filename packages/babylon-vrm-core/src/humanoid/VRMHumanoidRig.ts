import { Matrix, Quaternion, TransformNode, Vector3 } from '@babylonjs/core';
import type { Scene } from '@babylonjs/core';
import { VRMHumanBoneList } from './VRMHumanBoneList';
import { VRMHumanBoneParentMap } from './VRMHumanBoneParentMap';
import type { VRMHumanBones } from './VRMHumanBones';
import type { VRMHumanBoneName } from './VRMHumanBoneName';
import { VRMRig } from './VRMRig';

const _scaleScratch = new Vector3();
const _quatA = new Quaternion();
const _quatScratch = new Quaternion();
const _matScratch = new Matrix();

/**
 * A class representing the normalized rig of a VRM.
 *
 * Babylon counterpart of three-vrm's `VRMHumanoidRig`. Builds a parallel
 * TransformNode tree where each bone's local position is set to its
 * world-space offset from its parent in the source rig — this decouples
 * normalized bone rotation from the source rig's parent rotations, so
 * animations authored against this rig are skeleton-independent.
 *
 * `update()` propagates normalized rotations back into the raw rig.
 */
export class VRMHumanoidRig extends VRMRig {
  protected static _setupTransforms(
    modelRig: VRMRig,
    scene: Scene,
  ): {
    rigBones: VRMHumanBones;
    root: TransformNode;
    parentWorldRotations: { [boneName in VRMHumanBoneName]?: Quaternion };
    boneRotations: { [boneName in VRMHumanBoneName]?: Quaternion };
  } {
    const root = new TransformNode('VRMHumanoidRig', scene);

    const boneWorldPositions: { [boneName in VRMHumanBoneName]?: Vector3 } = {};
    const boneWorldRotations: { [boneName in VRMHumanBoneName]?: Quaternion } = {};
    const boneRotations: { [boneName in VRMHumanBoneName]?: Quaternion } = {};
    const parentWorldRotations: { [boneName in VRMHumanBoneName]?: Quaternion } = {};

    VRMHumanBoneList.forEach((boneName) => {
      const boneNode = modelRig.getBoneNode(boneName);
      if (!boneNode) return;

      const boneWorldPosition = new Vector3();
      const boneWorldRotation = new Quaternion();

      boneNode.computeWorldMatrix(true);
      // Babylon Matrix.decompose order: (scale, rotation, translation).
      boneNode.getWorldMatrix().decompose(_scaleScratch, boneWorldRotation, boneWorldPosition);

      boneWorldPositions[boneName] = boneWorldPosition;
      boneWorldRotations[boneName] = boneWorldRotation;

      const localQ = boneNode.rotationQuaternion ?? boneNode.rotation.toQuaternion();
      boneRotations[boneName] = localQ.clone();

      const parentWorldRotation = new Quaternion();
      const parent = boneNode.parent;
      if (parent && (parent as TransformNode).getWorldMatrix) {
        (parent as TransformNode).computeWorldMatrix(true);
        (parent as TransformNode).getWorldMatrix().decompose(_scaleScratch, parentWorldRotation, _scaleScratch);
      }
      parentWorldRotations[boneName] = parentWorldRotation;
    });

    const rigBones: Partial<VRMHumanBones> = {};
    VRMHumanBoneList.forEach((boneName) => {
      const boneNode = modelRig.getBoneNode(boneName);
      if (!boneNode) return;

      const boneWorldPosition = boneWorldPositions[boneName] as Vector3;

      // Walk up VRMHumanBoneParentMap to find the nearest ancestor that
      // is also a humanoid bone, so the normalized hierarchy is dense.
      let currentBoneName: VRMHumanBoneName | null = boneName;
      let parentBoneWorldPosition: Vector3 | undefined;
      while (parentBoneWorldPosition == null) {
        currentBoneName = VRMHumanBoneParentMap[currentBoneName];
        if (currentBoneName == null) break;
        parentBoneWorldPosition = boneWorldPositions[currentBoneName];
      }

      const rigBoneNode = new TransformNode('Normalized_' + boneNode.name, scene);
      rigBoneNode.rotationQuaternion = Quaternion.Identity();

      const parentRigBoneNode: TransformNode = currentBoneName ? (rigBones[currentBoneName]?.node ?? root) : root;
      rigBoneNode.parent = parentRigBoneNode;

      rigBoneNode.position.copyFrom(boneWorldPosition);
      if (parentBoneWorldPosition) {
        rigBoneNode.position.subtractInPlace(parentBoneWorldPosition);
      }

      rigBones[boneName] = { node: rigBoneNode };
    });

    return {
      rigBones: rigBones as VRMHumanBones,
      root,
      parentWorldRotations,
      boneRotations,
    };
  }

  public readonly original: VRMRig;
  public readonly root: TransformNode;
  protected readonly _parentWorldRotations: { [boneName in VRMHumanBoneName]?: Quaternion };
  protected readonly _boneRotations: { [boneName in VRMHumanBoneName]?: Quaternion };

  public constructor(humanoid: VRMRig, scene: Scene) {
    const { rigBones, root, parentWorldRotations, boneRotations } = VRMHumanoidRig._setupTransforms(humanoid, scene);

    super(rigBones);

    this.original = humanoid;
    this.root = root;
    this._parentWorldRotations = parentWorldRotations;
    this._boneRotations = boneRotations;
  }

  /**
   * Propagate normalized rig pose into the raw rig.
   *
   * Algorithm (mirrors three-vrm's `VRMHumanoidRig.update`):
   *   raw.q = invParentRest * rigBoneNode.q * parentRest * boneRest
   * where `parentRest` is the parent world rotation captured at rest
   * and `boneRest` is the original local rotation of the raw bone.
   */
  public update(): void {
    VRMHumanBoneList.forEach((boneName) => {
      const boneNode = this.original.getBoneNode(boneName);
      if (boneNode == null) return;

      const rigBoneNode = this.getBoneNode(boneName);
      if (rigBoneNode == null) return;

      const parentWorldRotation = this._parentWorldRotations[boneName];
      const boneRotation = this._boneRotations[boneName];
      if (parentWorldRotation == null || boneRotation == null) return;

      const rigQ = rigBoneNode.rotationQuaternion ?? rigBoneNode.rotation.toQuaternion();
      const invParentWorldRotation = _quatA.copyFrom(parentWorldRotation).invertInPlace();

      // out = invParentWorld * rigQ * parentWorld * boneRest
      // Three.js order:
      //   q = rigQ.clone().multiply(parentWorld).premultiply(invParentWorld).multiply(boneRest)
      //     = invParentWorld * rigQ * parentWorld * boneRest
      // Build it explicitly using Babylon's `a.multiplyToRef(b, dst) => dst = a*b`.
      const out = boneNode.rotationQuaternion ?? new Quaternion();
      // step 1: tmp = rigQ * parentWorld
      rigQ.multiplyToRef(parentWorldRotation, _quatScratch);
      // step 2: tmp = invParentWorld * tmp
      invParentWorldRotation.multiplyToRef(_quatScratch, out);
      // step 3: out = tmp * boneRest
      out.multiplyInPlace(boneRotation);
      boneNode.rotationQuaternion = out;

      // Hips: also propagate normalized world position back to raw local position.
      if (boneName === 'hips') {
        rigBoneNode.computeWorldMatrix(true);
        const boneWorldPosition = rigBoneNode.getAbsolutePosition();

        const rawParent = boneNode.parent as TransformNode | null;
        if (rawParent) {
          rawParent.computeWorldMatrix(true);
          rawParent.getWorldMatrix().invertToRef(_matScratch);
          Vector3.TransformCoordinatesToRef(boneWorldPosition, _matScratch, boneNode.position);
        } else {
          boneNode.position.copyFrom(boneWorldPosition);
        }
      }
    });
  }
}
