import type { TransformNode } from '@babylonjs/core';
import type { VRMSpringBoneJoint } from './VRMSpringBoneJoint';

/**
 * Owns every spring-bone joint for a single VRM and runs them in the
 * correct order each frame.
 *
 * Babylon counterpart of three-vrm's `VRMSpringBoneManager`.
 *
 * The sort order matters: a child joint's parent must be advanced
 * first so the child reads up-to-date world matrices. We walk
 * ancestors in `_sortJoints` exactly like three-vrm does (ancestor
 * scan via `traverseAncestors`).
 */
export class VRMSpringBoneManager {
  private readonly _joints = new Set<VRMSpringBoneJoint>();
  private _sortedJoints: VRMSpringBoneJoint[] = [];
  private _sortDirty = true;
  private readonly _objectJointsMap = new Map<TransformNode, Set<VRMSpringBoneJoint>>();

  public get joints(): ReadonlySet<VRMSpringBoneJoint> {
    return this._joints;
  }

  public addJoint(joint: VRMSpringBoneJoint): void {
    this._joints.add(joint);
    let perObject = this._objectJointsMap.get(joint.bone);
    if (perObject == null) {
      perObject = new Set();
      this._objectJointsMap.set(joint.bone, perObject);
    }
    perObject.add(joint);
    this._sortDirty = true;
  }

  public deleteJoint(joint: VRMSpringBoneJoint): void {
    this._joints.delete(joint);
    const perObject = this._objectJointsMap.get(joint.bone);
    if (perObject != null) {
      perObject.delete(joint);
      if (perObject.size === 0) this._objectJointsMap.delete(joint.bone);
    }
    this._sortDirty = true;
  }

  public setInitState(): void {
    this._ensureSorted();
    for (const joint of this._sortedJoints) {
      joint.bone.computeWorldMatrix(true);
      joint.setInitState();
    }
  }

  public reset(): void {
    this._ensureSorted();
    for (const joint of this._sortedJoints) {
      joint.reset();
    }
  }

  public update(delta: number): void {
    this._ensureSorted();
    for (const joint of this._sortedJoints) {
      joint.bone.computeWorldMatrix(true);
      joint.update(delta);
    }
  }

  /**
   * Topologically sort joints so each joint comes after every joint
   * whose bone is one of its ancestors. We walk up from each joint's
   * bone via `parent` chains and emit ancestors first via DFS post-
   * order, mirroring three-vrm's recursion.
   */
  private _ensureSorted(): void {
    if (!this._sortDirty) return;
    this._sortDirty = false;

    const tried = new Set<VRMSpringBoneJoint>();
    const done = new Set<VRMSpringBoneJoint>();
    const result: VRMSpringBoneJoint[] = [];

    for (const joint of this._joints) {
      this._visit(joint, tried, done, result);
    }
    this._sortedJoints = result;
  }

  private _visit(
    joint: VRMSpringBoneJoint,
    tried: Set<VRMSpringBoneJoint>,
    done: Set<VRMSpringBoneJoint>,
    result: VRMSpringBoneJoint[],
  ): void {
    if (done.has(joint)) return;
    if (tried.has(joint)) {
      // Cycle: degrade gracefully (three-vrm logs a warning + drops).
      console.warn('VRMSpringBoneManager: spring-bone dependency cycle detected; skipping');
      return;
    }
    tried.add(joint);

    // Walk up the bone's ancestors. For each ancestor that is itself
    // the bone of another joint, recurse into that joint first.
    let head: TransformNode | null = (joint.bone.parent as TransformNode | null) ?? null;
    while (head != null && (head as TransformNode).getWorldMatrix != null) {
      const set = this._objectJointsMap.get(head);
      if (set != null) {
        for (const ancestorJoint of set) {
          if (ancestorJoint !== joint) this._visit(ancestorJoint, tried, done, result);
        }
      }
      head = (head as TransformNode).parent as TransformNode | null;
    }

    result.push(joint);
    done.add(joint);
  }
}
