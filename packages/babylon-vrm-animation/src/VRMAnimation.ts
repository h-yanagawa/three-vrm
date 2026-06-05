import type { VRMExpressionPresetName, VRMHumanBoneName } from '@h-yanagawa/babylon-vrm-core';

/**
 * Engine-agnostic keyframe track. `times` and `values` are flat
 * Float32Arrays sized for the data type (1 component for floats,
 * 3 for vectors, 4 for quaternions).
 */
export interface VRMKeyframeTrack {
  times: Float32Array;
  values: Float32Array;
  /**
   * glTF interpolation mode for the underlying sampler. We honour
   * `LINEAR` and `STEP`; `CUBICSPLINE` collapses to `LINEAR` because
   * VRMA producers typically don't use it for humanoid keys.
   */
  interpolation: 'LINEAR' | 'STEP' | 'CUBICSPLINE';
}

/**
 * Engine-agnostic parsed `.vrma` animation — the output of
 * `parseVrmAnimation`. Quaternion values are already converted from
 * world-space (T-pose-relative, as authored) to parent-local; the
 * caller (`createVRMAnimationGroup`) just plays them straight.
 */
export class VRMAnimation {
  public duration = 0;

  /** World position of the source-rig hips at rest, used for retargeting scale. */
  public restHipsPosition: [number, number, number] = [0, 0, 0];

  public humanoidTracks: {
    /** Only the `'hips'` key is meaningful; other bones may not translate. */
    translation: Map<'hips', VRMKeyframeTrack>;
    rotation: Map<VRMHumanBoneName, VRMKeyframeTrack>;
  } = {
    translation: new Map(),
    rotation: new Map(),
  };

  public expressionTracks: {
    preset: Map<VRMExpressionPresetName, VRMKeyframeTrack>;
    custom: Map<string, VRMKeyframeTrack>;
  } = {
    preset: new Map(),
    custom: new Map(),
  };

  /** `.vrma` lookAt is stored as a quaternion track on a synthetic node. */
  public lookAtTrack: VRMKeyframeTrack | null = null;
}
