import type { VRMExpression } from './VRMExpression';
import type { VRMExpressionPresetName } from './VRMExpressionPresetName';

function saturate(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Holds the registry of `VRMExpression`s for a single VRM and
 * orchestrates their per-frame weight application, including the
 * blink / lookAt / mouth override semantics defined in VRMC_vrm.
 *
 * Babylon counterpart of three-vrm's `VRMExpressionManager` — pure
 * engine-agnostic logic.
 */
export class VRMExpressionManager {
  /** Names of expressions tagged as belonging to the "blink" group. */
  public blinkExpressionNames: string[] = ['blink', 'blinkLeft', 'blinkRight'];

  /** Names tagged as "lookAt". */
  public lookAtExpressionNames: string[] = ['lookLeft', 'lookRight', 'lookUp', 'lookDown'];

  /** Names tagged as "mouth". */
  public mouthExpressionNames: string[] = ['aa', 'ee', 'ih', 'oh', 'ou'];

  private readonly _expressions: VRMExpression[] = [];
  private readonly _expressionMap: Record<string, VRMExpression> = {};

  public get expressions(): readonly VRMExpression[] {
    return this._expressions;
  }

  public get expressionMap(): Record<string, VRMExpression> {
    return this._expressionMap;
  }

  public registerExpression(expression: VRMExpression): void {
    this._expressions.push(expression);
    this._expressionMap[expression.expressionName] = expression;
  }

  public unregisterExpression(expression: VRMExpression): void {
    const i = this._expressions.indexOf(expression);
    if (i !== -1) this._expressions.splice(i, 1);
    delete this._expressionMap[expression.expressionName];
  }

  public getExpression(name: VRMExpressionPresetName | string): VRMExpression | null {
    return this._expressionMap[name] ?? null;
  }

  public getValue(name: VRMExpressionPresetName | string): number | null {
    return this.getExpression(name)?.weight ?? null;
  }

  public setValue(name: VRMExpressionPresetName | string, weight: number): void {
    const expr = this.getExpression(name);
    if (expr != null) expr.weight = saturate(weight);
  }

  public resetValues(): void {
    for (const expr of this._expressions) {
      expr.weight = 0.0;
    }
  }

  /**
   * Run one update tick:
   *   1. Compute the blink/lookAt/mouth multipliers from any expression
   *      flagged as overriding that group.
   *   2. Clear every bind back to its captured initial state.
   *   3. Apply each expression's weight × group multiplier.
   *
   * Called from `BabylonVRM.update()`; safe to call manually too.
   */
  public update(): void {
    const m = this._calculateWeightMultipliers();

    for (const expr of this._expressions) {
      expr.clearAppliedWeight();
    }

    for (const expr of this._expressions) {
      let multiplier = 1.0;
      const name = expr.expressionName;

      if (this.blinkExpressionNames.includes(name)) multiplier *= m.blink;
      if (this.lookAtExpressionNames.includes(name)) multiplier *= m.lookAt;
      if (this.mouthExpressionNames.includes(name)) multiplier *= m.mouth;

      expr.applyWeight({ multiplier });
    }
  }

  private _calculateWeightMultipliers(): { blink: number; lookAt: number; mouth: number } {
    let blink = 1.0;
    let lookAt = 1.0;
    let mouth = 1.0;

    for (const expr of this._expressions) {
      blink -= expr.overrideBlinkAmount;
      lookAt -= expr.overrideLookAtAmount;
      mouth -= expr.overrideMouthAmount;
    }

    return {
      blink: Math.max(0, blink),
      lookAt: Math.max(0, lookAt),
      mouth: Math.max(0, mouth),
    };
  }
}
