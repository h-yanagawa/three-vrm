import type { VRMSpringBoneCollider } from './VRMSpringBoneCollider';

/**
 * Named bag of colliders that can be referenced by multiple joints.
 */
export interface VRMSpringBoneColliderGroup {
  name?: string;
  colliders: VRMSpringBoneCollider[];
}
