import type { VRMExpressionBind } from './VRMExpressionBind';
import type { VRMExpressionOverrideType } from './VRMExpressionOverrideType';

/**
 * A single VRM expression. Holds a list of binds (morph targets,
 * material colors, texture transforms) that fire together when this
 * expression's weight is non-zero.
 *
 * Babylon counterpart of three-vrm's `VRMExpression`. Engine-agnostic
 * so binds of any type can be attached.
 */
export class VRMExpression {
  public readonly expressionName: string;

  /** Current driving weight, in `[0, 1]`. */
  public weight = 0.0;

  /** When true, `outputWeight` snaps to 0/1 around the 0.5 threshold. */
  public isBinary = false;

  public overrideBlink: VRMExpressionOverrideType = 'none';
  public overrideLookAt: VRMExpressionOverrideType = 'none';
  public overrideMouth: VRMExpressionOverrideType = 'none';

  private readonly _binds: VRMExpressionBind[] = [];

  public constructor(expressionName: string) {
    this.expressionName = expressionName;
  }

  public get binds(): readonly VRMExpressionBind[] {
    return this._binds;
  }

  /**
   * The weight after isBinary thresholding. `applyWeight` further
   * multiplies this by the per-category override multiplier.
   */
  public get outputWeight(): number {
    if (this.isBinary) {
      return this.weight > 0.5 ? 1.0 : 0.0;
    }
    return this.weight;
  }

  public get overrideBlinkAmount(): number {
    return overrideAmount(this.overrideBlink, this.outputWeight);
  }

  public get overrideLookAtAmount(): number {
    return overrideAmount(this.overrideLookAt, this.outputWeight);
  }

  public get overrideMouthAmount(): number {
    return overrideAmount(this.overrideMouth, this.outputWeight);
  }

  public addBind(bind: VRMExpressionBind): void {
    this._binds.push(bind);
  }

  public deleteBind(bind: VRMExpressionBind): void {
    const i = this._binds.indexOf(bind);
    if (i !== -1) this._binds.splice(i, 1);
  }

  public applyWeight(options?: { multiplier?: number }): void {
    let actual = this.outputWeight * (options?.multiplier ?? 1.0);
    if (this.isBinary && actual < 1.0) {
      actual = 0.0;
    }
    for (const bind of this._binds) {
      bind.applyWeight(actual);
    }
  }

  public clearAppliedWeight(): void {
    for (const bind of this._binds) {
      bind.clearAppliedWeight();
    }
  }
}

function overrideAmount(type: VRMExpressionOverrideType, output: number): number {
  if (type === 'block') return output > 0.0 ? 1.0 : 0.0;
  if (type === 'blend') return output;
  return 0.0;
}
