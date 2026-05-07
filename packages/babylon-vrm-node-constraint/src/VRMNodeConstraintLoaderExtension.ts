import type { IDisposable } from '@babylonjs/core';
import type { IGLTFLoaderExtension } from '@babylonjs/loaders/glTF/glTFFileLoader';
import type { GLTFLoader } from '@babylonjs/loaders/glTF/2.0/glTFLoader';
import type { INode } from '@babylonjs/loaders/glTF/2.0/glTFLoaderInterfaces';
import type * as VRMCNCSchema from '@pixiv/types-vrmc-node-constraint-1.0';
import { VRMAimConstraint, type VRMAimAxis } from './VRMAimConstraint';
import { VRMNodeConstraintManager } from './VRMNodeConstraintManager';
import { VRMRollConstraint, type VRMRollAxis } from './VRMRollConstraint';
import { VRMRotationConstraint } from './VRMRotationConstraint';

const NAME = 'VRMC_node_constraint';
const POSSIBLE_SPEC_VERSIONS = new Set(['1.0', '1.0-beta']);

/**
 * Babylon `IGLTFLoaderExtension` for VRMC_node_constraint. Walks every
 * node's extension JSON during `onReady`, builds the Aim/Rotation/Roll
 * constraints against the resolved Babylon TransformNodes, and runs
 * the manager's initial `setInitState` once before the first frame.
 */
export class VRMNodeConstraintLoaderExtension implements IGLTFLoaderExtension, IDisposable {
  public readonly name: string = NAME;
  public enabled: boolean = true;

  private _loader: GLTFLoader;

  /** Populated in `onReady`. `null` if no constraints were declared. */
  public manager: VRMNodeConstraintManager | null = null;

  public constructor(loader: GLTFLoader) {
    this._loader = loader;
  }

  public dispose(): void {
    this.manager = null;
  }

  public onReady(): void {
    const used = this._loader.gltf.extensionsUsed;
    if (used == null || used.indexOf(NAME) === -1) return;

    const nodes = this._loader.gltf.nodes;
    if (nodes == null) return;

    const manager = new VRMNodeConstraintManager();

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i] as INode | undefined;
      const ext = node?.extensions?.[NAME] as VRMCNCSchema.VRMCNodeConstraint | undefined;
      if (ext == null) continue;

      if (ext.specVersion != null && !POSSIBLE_SPEC_VERSIONS.has(ext.specVersion)) {
        console.warn(`VRMNodeConstraintLoaderExtension: unknown specVersion "${ext.specVersion}"`);
        continue;
      }

      const destination = node?._babylonTransformNode;
      if (destination == null) continue;

      const def = ext.constraint;
      if (def == null) continue;

      let constraint = null;
      if (def.roll != null) {
        const source = nodes[def.roll.source]?._babylonTransformNode;
        if (source == null) continue;
        const c = new VRMRollConstraint(destination, source);
        c.rollAxis = def.roll.rollAxis as VRMRollAxis;
        c.weight = def.roll.weight ?? 1.0;
        constraint = c;
      } else if (def.aim != null) {
        const source = nodes[def.aim.source]?._babylonTransformNode;
        if (source == null) continue;
        const c = new VRMAimConstraint(destination, source);
        c.aimAxis = def.aim.aimAxis as VRMAimAxis;
        c.weight = def.aim.weight ?? 1.0;
        constraint = c;
      } else if (def.rotation != null) {
        const source = nodes[def.rotation.source]?._babylonTransformNode;
        if (source == null) continue;
        const c = new VRMRotationConstraint(destination, source);
        c.weight = def.rotation.weight ?? 1.0;
        constraint = c;
      }

      if (constraint != null) manager.addConstraint(constraint);
    }

    if (manager.constraints.size === 0) return;

    manager.setInitState();
    this.manager = manager;
  }
}
