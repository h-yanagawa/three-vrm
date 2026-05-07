import type { AbstractMesh } from '@babylonjs/core';
import type { VRMExpressionBind } from './VRMExpressionBind';

/**
 * Drives a glTF morph target across one or more primitive meshes.
 *
 * Babylon counterpart of three-vrm's `VRMExpressionMorphTargetBind`. A
 * single glTF mesh with multiple primitives lands as multiple
 * `AbstractMesh` instances in Babylon, each with its own
 * `MorphTargetManager` — so we hold an array and fan out writes.
 */
export class VRMExpressionMorphTargetBind implements VRMExpressionBind {
  public readonly primitives: AbstractMesh[];
  public readonly index: number;
  public readonly weight: number;

  public constructor(args: { primitives: AbstractMesh[]; index: number; weight: number }) {
    this.primitives = args.primitives;
    this.index = args.index;
    this.weight = args.weight;
  }

  public applyWeight(weight: number): void {
    for (const mesh of this.primitives) {
      const target = mesh.morphTargetManager?.getTarget(this.index);
      if (target == null) continue;
      // three-vrm semantics: additive accumulation onto the cleared
      // baseline. Multiple expressions can contribute to the same
      // morph target in a single frame.
      target.influence = target.influence + this.weight * weight;
    }
  }

  public clearAppliedWeight(): void {
    for (const mesh of this.primitives) {
      const target = mesh.morphTargetManager?.getTarget(this.index);
      if (target == null) continue;
      target.influence = 0.0;
    }
  }
}
