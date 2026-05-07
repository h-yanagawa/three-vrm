import { Quaternion, Vector3 } from '@babylonjs/core';
import type { VRMHumanBone } from './VRMHumanBone';
import type { VRMHumanBones } from './VRMHumanBones';
import type { VRMHumanBoneName } from './VRMHumanBoneName';
import type { VRMPose } from './VRMPose';
import type { TransformNode } from '@babylonjs/core';

const _v3A = new Vector3();
const _quatA = new Quaternion();

/**
 * A class represents the Rig of a VRM.
 *
 * Babylon counterpart of three-vrm's `VRMRig`. Operates on
 * `TransformNode` since the glTF loader links each humanoid bone to a
 * scene-graph TransformNode (see `Bone.linkTransformNode`).
 */
export class VRMRig {
  /**
   * A {@link VRMHumanBones} that contains all the human bones of the VRM.
   */
  public humanBones: VRMHumanBones;

  /**
   * A {@link VRMPose} that is its default state. Captured at construction.
   */
  public restPose: VRMPose;

  public constructor(humanBones: VRMHumanBones) {
    this.humanBones = humanBones;
    this.restPose = this.getAbsolutePose();
  }

  /**
   * Returns the current absolute pose of this humanoid as a {@link VRMPose}.
   * Includes initial T-pose offsets — not portable across models. Use
   * {@link getPose} for relative animation data.
   */
  public getAbsolutePose(): VRMPose {
    const pose = {} as VRMPose;

    Object.keys(this.humanBones).forEach((vrmBoneNameString) => {
      const vrmBoneName = vrmBoneNameString as VRMHumanBoneName;
      const node = this.getBoneNode(vrmBoneName);
      if (!node) return;

      const q = node.rotationQuaternion ?? node.rotation.toQuaternion();
      pose[vrmBoneName] = {
        position: [node.position.x, node.position.y, node.position.z],
        rotation: [q.x, q.y, q.z, q.w],
      };
    });

    return pose;
  }

  /**
   * Returns the current pose relative to the rest (T-pose) state.
   */
  public getPose(): VRMPose {
    const pose = {} as VRMPose;

    Object.keys(this.humanBones).forEach((boneNameString) => {
      const boneName = boneNameString as VRMHumanBoneName;
      const node = this.getBoneNode(boneName);
      if (!node) return;

      _v3A.set(0, 0, 0);
      _quatA.copyFromFloats(0, 0, 0, 1);

      const restState = this.restPose[boneName];
      if (restState?.position) {
        _v3A.set(-restState.position[0], -restState.position[1], -restState.position[2]);
      }
      if (restState?.rotation) {
        _quatA.copyFromFloats(
          restState.rotation[0],
          restState.rotation[1],
          restState.rotation[2],
          restState.rotation[3],
        );
        _quatA.invertInPlace();
      }

      _v3A.addInPlace(node.position);

      const nodeQ = node.rotationQuaternion ?? node.rotation.toQuaternion();
      // three's `_quatA.premultiply(node.quaternion)` means `_quatA = node.quaternion * _quatA`.
      // Babylon's `q.multiplyToRef(_quatA, _quatA)` means `_quatA = q * _quatA`.
      nodeQ.multiplyToRef(_quatA, _quatA);

      pose[boneName] = {
        position: [_v3A.x, _v3A.y, _v3A.z],
        rotation: [_quatA.x, _quatA.y, _quatA.z, _quatA.w],
      };
    });

    return pose;
  }

  /**
   * Apply a {@link VRMPose} expressed relative to rest pose to the bones.
   */
  public setPose(poseObject: VRMPose): void {
    Object.entries(poseObject).forEach(([boneNameString, state]) => {
      const boneName = boneNameString as VRMHumanBoneName;
      const node = this.getBoneNode(boneName);
      if (!node) return;

      const restState = this.restPose[boneName];
      if (!restState) return;

      if (state?.position) {
        node.position.set(state.position[0], state.position[1], state.position[2]);
        if (restState.position) {
          node.position.x += restState.position[0];
          node.position.y += restState.position[1];
          node.position.z += restState.position[2];
        }
      }

      if (state?.rotation) {
        const q = node.rotationQuaternion ?? new Quaternion();
        q.copyFromFloats(state.rotation[0], state.rotation[1], state.rotation[2], state.rotation[3]);
        if (restState.rotation) {
          _quatA.copyFromFloats(
            restState.rotation[0],
            restState.rotation[1],
            restState.rotation[2],
            restState.rotation[3],
          );
          // three: `q.multiply(rest)` → `q = q * rest`. Babylon equivalent:
          q.multiplyInPlace(_quatA);
        }
        node.rotationQuaternion = q;
      }
    });
  }

  /**
   * Reset the humanoid to its rest pose.
   */
  public resetPose(): void {
    Object.entries(this.restPose).forEach(([boneName, rest]) => {
      const node = this.getBoneNode(boneName as VRMHumanBoneName);
      if (!node) return;

      if (rest?.position) {
        node.position.set(rest.position[0], rest.position[1], rest.position[2]);
      }
      if (rest?.rotation) {
        const q = node.rotationQuaternion ?? new Quaternion();
        q.copyFromFloats(rest.rotation[0], rest.rotation[1], rest.rotation[2], rest.rotation[3]);
        node.rotationQuaternion = q;
      }
    });
  }

  public getBone(name: VRMHumanBoneName): VRMHumanBone | undefined {
    return this.humanBones[name] ?? undefined;
  }

  public getBoneNode(name: VRMHumanBoneName): TransformNode | null {
    return this.humanBones[name]?.node ?? null;
  }
}
