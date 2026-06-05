import type { TransformNode } from '@babylonjs/core';
import type { VRMNodeConstraint } from './VRMNodeConstraint';
import { traverseAncestorsFromRoot } from './utils/traverseAncestorsFromRoot';

/**
 * Owns every constraint registered for a single VRM and orchestrates
 * their per-frame update in dependency order.
 *
 * Babylon counterpart of three-vrm's `VRMNodeConstraintManager`.
 * Mirrors the recursive ancestor walk used to topologically sort
 * `setInitState`/`update` calls.
 */
export class VRMNodeConstraintManager {
  private readonly _constraints = new Set<VRMNodeConstraint>();
  private readonly _objectConstraintsMap = new Map<TransformNode, Set<VRMNodeConstraint>>();

  public get constraints(): ReadonlySet<VRMNodeConstraint> {
    return this._constraints;
  }

  public addConstraint(constraint: VRMNodeConstraint): void {
    this._constraints.add(constraint);

    let perObject = this._objectConstraintsMap.get(constraint.destination);
    if (perObject == null) {
      perObject = new Set();
      this._objectConstraintsMap.set(constraint.destination, perObject);
    }
    perObject.add(constraint);
  }

  public deleteConstraint(constraint: VRMNodeConstraint): void {
    this._constraints.delete(constraint);
    const perObject = this._objectConstraintsMap.get(constraint.destination);
    if (perObject != null) {
      perObject.delete(constraint);
      if (perObject.size === 0) this._objectConstraintsMap.delete(constraint.destination);
    }
  }

  public setInitState(): void {
    const tried = new Set<VRMNodeConstraint>();
    const done = new Set<VRMNodeConstraint>();
    for (const c of this._constraints) {
      this._processConstraint(c, tried, done, (cc) => cc.setInitState());
    }
  }

  public update(): void {
    const tried = new Set<VRMNodeConstraint>();
    const done = new Set<VRMNodeConstraint>();
    for (const c of this._constraints) {
      this._processConstraint(c, tried, done, (cc) => cc.update());
    }
  }

  /**
   * Recursive depth-first walk: before applying `callback` to
   * `constraint`, ensure all constraints whose destinations are on
   * the dependency chain (ancestors of any dep node) have already
   * been processed.
   */
  private _processConstraint(
    constraint: VRMNodeConstraint,
    tried: Set<VRMNodeConstraint>,
    done: Set<VRMNodeConstraint>,
    callback: (c: VRMNodeConstraint) => void,
  ): void {
    if (done.has(constraint)) return;
    if (tried.has(constraint)) {
      throw new Error('VRMNodeConstraintManager: circular dependency detected');
    }
    tried.add(constraint);

    for (const dep of constraint.dependencies) {
      traverseAncestorsFromRoot(dep, (ancestor) => {
        const set = this._objectConstraintsMap.get(ancestor);
        if (set == null) return;
        for (const depConstraint of set) {
          this._processConstraint(depConstraint, tried, done, callback);
        }
      });
    }

    callback(constraint);
    done.add(constraint);
  }
}
