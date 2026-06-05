import type { VRMExpressionManager } from '../expressions/VRMExpressionManager';
import type { VRMLookAtApplier } from './VRMLookAtApplier';
import type { VRMLookAtRangeMap } from './VRMLookAtRangeMap';

/**
 * Expression-driven look-at: drives the `lookUp/lookDown/lookLeft/
 * lookRight` expression weights as the target moves.
 *
 * Babylon counterpart of three-vrm's `VRMLookAtExpressionApplier`.
 * `rangeMapHorizontalInner` is unused (both eyes move together when
 * driven by expressions).
 */
export class VRMLookAtExpressionApplier implements VRMLookAtApplier {
  public readonly expressions: VRMExpressionManager;

  public rangeMapHorizontalInner: VRMLookAtRangeMap;
  public rangeMapHorizontalOuter: VRMLookAtRangeMap;
  public rangeMapVerticalDown: VRMLookAtRangeMap;
  public rangeMapVerticalUp: VRMLookAtRangeMap;

  public constructor(
    expressions: VRMExpressionManager,
    rangeMapHorizontalInner: VRMLookAtRangeMap,
    rangeMapHorizontalOuter: VRMLookAtRangeMap,
    rangeMapVerticalDown: VRMLookAtRangeMap,
    rangeMapVerticalUp: VRMLookAtRangeMap,
  ) {
    this.expressions = expressions;
    this.rangeMapHorizontalInner = rangeMapHorizontalInner;
    this.rangeMapHorizontalOuter = rangeMapHorizontalOuter;
    this.rangeMapVerticalDown = rangeMapVerticalDown;
    this.rangeMapVerticalUp = rangeMapVerticalUp;
  }

  public applyYawPitch(yaw: number, pitch: number): void {
    if (pitch < 0) {
      this.expressions.setValue('lookUp', this.rangeMapVerticalUp.map(-pitch));
      this.expressions.setValue('lookDown', 0);
    } else {
      this.expressions.setValue('lookDown', this.rangeMapVerticalDown.map(pitch));
      this.expressions.setValue('lookUp', 0);
    }

    if (yaw < 0) {
      this.expressions.setValue('lookRight', this.rangeMapHorizontalOuter.map(-yaw));
      this.expressions.setValue('lookLeft', 0);
    } else {
      this.expressions.setValue('lookLeft', this.rangeMapHorizontalOuter.map(yaw));
      this.expressions.setValue('lookRight', 0);
    }
  }
}
