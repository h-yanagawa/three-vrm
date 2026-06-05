/**
 * A single weight-driven side effect of a VRM expression. Binds are
 * additive: every frame the manager calls `clearAppliedWeight()` on
 * each bind to reset to its initial state, then `applyWeight(w)` for
 * each contributing expression accumulates onto the cleared baseline.
 */
export interface VRMExpressionBind {
  /**
   * Apply `weight` of this bind's effect. May be called multiple times
   * per frame for blended expressions.
   */
  applyWeight(weight: number): void;

  /**
   * Reset whatever this bind mutates back to its captured initial
   * state. Called once per frame before the round of `applyWeight`s.
   */
  clearAppliedWeight(): void;
}
