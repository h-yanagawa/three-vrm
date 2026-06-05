import { saturate } from './utils/saturate';

/**
 * Curve-clamp from input (yaw or pitch in degrees) to output (degrees
 * for bone applier, weight 0-1 for expression applier).
 *
 * Babylon counterpart of three-vrm's `VRMLookAtRangeMap`. Mirrors the
 * spec's piecewise-linear mapping:
 *   `output = outputScale * saturate(input / inputMaxValue)`.
 */
export class VRMLookAtRangeMap {
  /** Angle (degrees) at which the output saturates. Must be ≥ 0.01. */
  public inputMaxValue: number;
  /** Output scale factor (degrees for bone, weight for expression). */
  public outputScale: number;

  public constructor(inputMaxValue: number, outputScale: number) {
    this.inputMaxValue = inputMaxValue;
    this.outputScale = outputScale;
  }

  public map(src: number): number {
    return this.outputScale * saturate(src / this.inputMaxValue);
  }
}
