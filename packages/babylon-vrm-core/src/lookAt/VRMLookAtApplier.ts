/**
 * Strategy interface for applying yaw/pitch to a VRM model. The
 * VRMC_vrm spec offers two implementations:
 *  - {@link VRMLookAtBoneApplier} — rotates the eye bones.
 *  - {@link VRMLookAtExpressionApplier} — drives lookUp/lookDown/
 *    lookLeft/lookRight expression weights.
 */
export interface VRMLookAtApplier {
  /** Apply yaw (degrees) and pitch (degrees) to the model. */
  applyYawPitch(yaw: number, pitch: number): void;
}
