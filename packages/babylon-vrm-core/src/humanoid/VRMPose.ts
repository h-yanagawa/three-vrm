import type { VRMHumanBoneName } from './VRMHumanBoneName';
import type { VRMPoseTransform } from './VRMPoseTransform';

/**
 * Represents a pose that VRM can do.
 *
 * See {@link VRMHumanBone} for complete list of bone names.
 * Note that certain VRM models might not have every bones defined in {@link VRMHumanBone}.
 */
export type VRMPose = {
  [boneName in VRMHumanBoneName]?: VRMPoseTransform;
};
