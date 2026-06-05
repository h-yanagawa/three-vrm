import type { TransformNode } from '@babylonjs/core';

/**
 * Base contract for a single VRMC_node_constraint binding.
 *
 * Babylon counterpart of three-vrm's `VRMNodeConstraint`. Holds the
 * destination/source TransformNodes and a blend weight; the manager
 * orchestrates rest-pose capture (`setInitState`) and per-frame
 * application (`update`).
 */
export abstract class VRMNodeConstraint {
  public readonly destination: TransformNode;
  public readonly source: TransformNode;

  /** Blend factor in [0, 1]. */
  public weight = 1.0;

  public constructor(destination: TransformNode, source: TransformNode) {
    this.destination = destination;
    this.source = source;
  }

  /**
   * The set of nodes whose world transforms must be settled before
   * this constraint is applied. The manager uses these edges for its
   * topological sort.
   */
  public abstract get dependencies(): Set<TransformNode>;

  /** Capture rest pose. Called once after the VRM finishes loading. */
  public abstract setInitState(): void;

  /** Apply this constraint to the destination's local rotation. */
  public abstract update(): void;
}
