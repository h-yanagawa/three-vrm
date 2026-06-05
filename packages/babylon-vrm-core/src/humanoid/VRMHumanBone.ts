import type { TransformNode } from '@babylonjs/core';

/**
 * An interface represents a single human bone of a VRM.
 *
 * Babylon counterpart of three-vrm's `VRMHumanBone`. The `node` field
 * holds the `TransformNode` linked to the underlying skeleton bone via
 * `Bone.linkTransformNode`. Mutate the TransformNode (not the Bone) to
 * pose the avatar — see `Skeleton.prepare()` for the sync direction.
 */
export interface VRMHumanBone {
  node: TransformNode;
}
