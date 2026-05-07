import type { AbstractMesh, Bone, TransformNode } from '@babylonjs/core';

// Babylon `VertexBuffer.MatricesIndicesKind` / `MatricesWeightsKind`
// are class-level statics initialised at module load. The UMD bundle
// served at cdn.babylonjs.com does not surface them on `window.BABYLON`,
// so we use the canonical string values directly.
const VB_MATRICES_INDICES = 'matricesIndices';
const VB_MATRICES_WEIGHTS = 'matricesWeights';
import type { VRMHumanoid } from '../humanoid/VRMHumanoid';
import type { VRMFirstPersonMeshAnnotation } from './VRMFirstPersonMeshAnnotation';

/** Babylon's default mesh layer mask (visible to all layers). */
const DEFAULT_LAYER_MASK = 0x0fffffff;

/** First-person camera mask: bit 0 of the user-controlled layer range. */
export const VRM_FIRST_PERSON_ONLY_LAYER = 0x40000000;
/** Third-person camera mask: bit 1. */
export const VRM_THIRD_PERSON_ONLY_LAYER = 0x20000000;

export interface VRMFirstPersonSetupOptions {
  /**
   * Override the layer mask used for first-person-only meshes.
   * Defaults to `VRM_FIRST_PERSON_ONLY_LAYER`.
   */
  firstPersonOnlyLayer?: number;
  /**
   * Override the layer mask used for third-person-only meshes.
   * Defaults to `VRM_THIRD_PERSON_ONLY_LAYER`.
   */
  thirdPersonOnlyLayer?: number;
}

/**
 * Implements VRMC_vrm.firstPerson camera-mask annotations on Babylon
 * meshes. Mirrors three-vrm's `VRMFirstPerson` API, but operates on
 * `AbstractMesh.layerMask` instead of `Object3D.layers`.
 *
 * For `auto`-annotated meshes that have at least one vertex skinned to
 * the head bone (or any descendant), this implementation classifies
 * the entire mesh as third-person-only — a safe approximation that
 * guarantees a clean first-person view. The full per-triangle headless
 * mesh generation that three-vrm does is more nuanced; we may upgrade
 * to that later if a use-case requires it.
 */
export class VRMFirstPerson {
  public readonly humanoid: VRMHumanoid;
  public readonly meshAnnotations: VRMFirstPersonMeshAnnotation[];

  private _firstPersonOnlyLayer = VRM_FIRST_PERSON_ONLY_LAYER;
  private _thirdPersonOnlyLayer = VRM_THIRD_PERSON_ONLY_LAYER;
  private _initialized = false;

  public constructor(humanoid: VRMHumanoid, meshAnnotations: VRMFirstPersonMeshAnnotation[]) {
    this.humanoid = humanoid;
    this.meshAnnotations = meshAnnotations;
  }

  public get firstPersonOnlyLayer(): number {
    return this._firstPersonOnlyLayer;
  }

  public get thirdPersonOnlyLayer(): number {
    return this._thirdPersonOnlyLayer;
  }

  /**
   * Apply the camera-mask annotations to the meshes. Idempotent —
   * subsequent calls with new options are no-ops.
   *
   * The caller is responsible for setting the corresponding mask on
   * the camera(s): the first-person camera should AND with
   * `firstPersonOnlyLayer | DEFAULT`, the third-person with
   * `thirdPersonOnlyLayer | DEFAULT`.
   */
  public setup(options?: VRMFirstPersonSetupOptions): void {
    if (this._initialized) return;
    this._initialized = true;

    if (options?.firstPersonOnlyLayer != null) {
      this._firstPersonOnlyLayer = options.firstPersonOnlyLayer;
    }
    if (options?.thirdPersonOnlyLayer != null) {
      this._thirdPersonOnlyLayer = options.thirdPersonOnlyLayer;
    }

    const headRelatedBoneNames = this._collectHeadRelatedBoneNames();

    for (const annotation of this.meshAnnotations) {
      switch (annotation.type) {
        case 'firstPersonOnly':
          for (const m of annotation.meshes) m.layerMask = this._firstPersonOnlyLayer;
          break;
        case 'thirdPersonOnly':
          for (const m of annotation.meshes) m.layerMask = this._thirdPersonOnlyLayer;
          break;
        case 'both':
          for (const m of annotation.meshes) m.layerMask = DEFAULT_LAYER_MASK;
          break;
        case 'auto': {
          for (const m of annotation.meshes) {
            if (this._isMeshSkinnedToHead(m, headRelatedBoneNames)) {
              m.layerMask = this._thirdPersonOnlyLayer;
            } else {
              m.layerMask = DEFAULT_LAYER_MASK;
            }
          }
          break;
        }
      }
    }
  }

  /**
   * Collect names of head bone + its descendants in the raw rig. Used
   * to identify which skin indices count as "head" for the auto mode.
   */
  private _collectHeadRelatedBoneNames(): Set<string> {
    const head = this.humanoid.getRawBoneNode('head');
    const result = new Set<string>();
    if (head == null) return result;
    walk(head, result);
    return result;
  }

  /**
   * Returns true if any vertex in `mesh` has non-zero weight on a bone
   * that is the head or a descendant of the head.
   */
  private _isMeshSkinnedToHead(mesh: AbstractMesh, headRelatedBoneNames: Set<string>): boolean {
    const skeleton = mesh.skeleton;
    if (skeleton == null) return false;

    // Map glTF bone index → Babylon bone name. We check by name because
    // VRMHumanoid stores the linked TransformNodes, whose name matches
    // the corresponding Bone's name on the skeleton.
    const headBoneIndices = new Set<number>();
    for (let i = 0; i < skeleton.bones.length; i++) {
      const bone: Bone = skeleton.bones[i];
      const linked: TransformNode | null = bone.getTransformNode();
      const candidateName = linked?.name ?? bone.name;
      if (headRelatedBoneNames.has(candidateName)) {
        headBoneIndices.add(i);
      }
    }
    if (headBoneIndices.size === 0) return false;

    const matricesIndices = mesh.getVerticesData(VB_MATRICES_INDICES);
    const matricesWeights = mesh.getVerticesData(VB_MATRICES_WEIGHTS);
    if (matricesIndices == null || matricesWeights == null) return false;

    // Walk vertex × influence; bail early on the first hit.
    for (let v = 0; v < matricesIndices.length; v += 4) {
      for (let k = 0; k < 4; k++) {
        if (matricesWeights[v + k] > 0 && headBoneIndices.has(matricesIndices[v + k])) {
          return true;
        }
      }
    }
    return false;
  }
}

function walk(node: TransformNode, out: Set<string>): void {
  out.add(node.name);
  for (const child of node.getChildren()) {
    if ((child as TransformNode).getChildren) {
      walk(child as TransformNode, out);
    }
  }
}
