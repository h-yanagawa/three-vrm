/* eslint-disable @typescript-eslint/naming-convention */

/**
 * Names for VRMC_vrm preset expressions.
 *
 * Ref: https://github.com/vrm-c/vrm-specification/tree/master/specification/VRMC_vrm-1.0/expressions.md
 */
export const VRMExpressionPresetName = {
  Aa: 'aa',
  Ee: 'ee',
  Ih: 'ih',
  Oh: 'oh',
  Ou: 'ou',
  Blink: 'blink',
  Happy: 'happy',
  Angry: 'angry',
  Sad: 'sad',
  Relaxed: 'relaxed',
  LookUp: 'lookUp',
  Surprised: 'surprised',
  LookDown: 'lookDown',
  LookLeft: 'lookLeft',
  LookRight: 'lookRight',
  BlinkLeft: 'blinkLeft',
  BlinkRight: 'blinkRight',
  Neutral: 'neutral',
} as const;

export type VRMExpressionPresetName = (typeof VRMExpressionPresetName)[keyof typeof VRMExpressionPresetName];
