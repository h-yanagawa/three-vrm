import { Vector3 } from '@babylonjs/core';

/**
 * Per-joint physics parameters. Defaults match three-vrm.
 */
export interface VRMSpringBoneJointSettings {
  /** Collider hit radius. */
  hitRadius: number;
  /** Spring stiffness pulling the tail back to its rest direction. */
  stiffness: number;
  /** Magnitude of the gravity force. */
  gravityPower: number;
  /** Direction of gravity in world space (defaults to -Y). */
  gravityDir: Vector3;
  /** Velocity damping in `[0, 1]` (1 = critically damped). */
  dragForce: number;
}

export function defaultVRMSpringBoneJointSettings(): VRMSpringBoneJointSettings {
  return {
    hitRadius: 0,
    stiffness: 1.0,
    gravityPower: 0,
    gravityDir: new Vector3(0, -1, 0),
    dragForce: 0.4,
  };
}
