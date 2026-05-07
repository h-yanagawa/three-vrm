import type * as V0VRM from '@pixiv/types-vrm-0.0';
import type * as V1VRMSchema from '@pixiv/types-vrmc-vrm-1.0';
import { Color3, Vector2 } from '@babylonjs/core';
import type { AbstractMesh, IDisposable, Material } from '@babylonjs/core';
import type { IGLTFLoaderExtension } from '@babylonjs/loaders/glTF/glTFFileLoader';
import type { GLTFLoader } from '@babylonjs/loaders/glTF/2.0/glTFLoader';
import type { IMaterial, INode } from '@babylonjs/loaders/glTF/2.0/glTFLoaderInterfaces';
import { VRMExpression } from '../expressions/VRMExpression';
import { VRMExpressionManager } from '../expressions/VRMExpressionManager';
import { VRMExpressionMaterialColorBind } from '../expressions/VRMExpressionMaterialColorBind';
import type { VRMExpressionMaterialColorType } from '../expressions/VRMExpressionMaterialColorType';
import { VRMExpressionMorphTargetBind } from '../expressions/VRMExpressionMorphTargetBind';
import { VRMExpressionTextureTransformBind } from '../expressions/VRMExpressionTextureTransformBind';
import { VRMFirstPerson } from '../firstPerson/VRMFirstPerson';
import type { VRMFirstPersonMeshAnnotation } from '../firstPerson/VRMFirstPersonMeshAnnotation';
import type { VRMFirstPersonMeshAnnotationType } from '../firstPerson/VRMFirstPersonMeshAnnotationType';
import { VRMLookAt } from '../lookAt/VRMLookAt';
import type { VRMLookAtApplier } from '../lookAt/VRMLookAtApplier';
import { VRMLookAtBoneApplier } from '../lookAt/VRMLookAtBoneApplier';
import { VRMLookAtExpressionApplier } from '../lookAt/VRMLookAtExpressionApplier';
import { VRMLookAtRangeMap } from '../lookAt/VRMLookAtRangeMap';
import { VRMHumanoid } from '../humanoid/VRMHumanoid';
import type { VRMHumanBones } from '../humanoid/VRMHumanBones';
import { VRMRequiredHumanBoneName } from '../humanoid/VRMRequiredHumanBoneName';
import type { VRM0Meta } from '../meta/VRM0Meta';
import type { VRM1Meta } from '../meta/VRM1Meta';
import type { VRMMeta } from '../meta/VRMMeta';
import type { VRMRuntime } from '../VRMRuntime';

const NAME = 'VRMC_vrm';
const POSSIBLE_SPEC_VERSIONS = new Set(['1.0', '1.0-beta']);

/**
 * Map from VRM 1.0-beta thumb bone names to the finalized 1.0 names.
 */
const thumbBoneNameMap: { [key: string]: V1VRMSchema.HumanoidHumanBoneName | undefined } = {
  leftThumbProximal: 'leftThumbMetacarpal',
  leftThumbIntermediate: 'leftThumbProximal',
  rightThumbProximal: 'rightThumbMetacarpal',
  rightThumbIntermediate: 'rightThumbProximal',
};

export interface VRMCoreLoaderExtensionOptions {
  /**
   * Whether `VRMHumanoid.update()` should auto-propagate normalized
   * bones into raw bones on each call. Default `true`.
   */
  autoUpdateHumanBones?: boolean;
}

/**
 * Babylon `IGLTFLoaderExtension` implementing the `VRMC_vrm` extension
 * (and its VRM 0.x predecessor `VRM`).
 *
 * Lifecycle:
 *   1. `onLoading()` — capture the parsed extension JSON before scene
 *      traversal begins.
 *   2. `onReady()` — every node now has `_babylonTransformNode` set, so
 *      build the VRM humanoid + meta and stash it on the loader-scoped
 *      runtime registry.
 */
export class VRMCoreLoaderExtension implements IGLTFLoaderExtension, IDisposable {
  public readonly name: string = NAME;
  public enabled: boolean = true;

  private _loader: GLTFLoader;
  private _options: VRMCoreLoaderExtensionOptions;

  private _v1Extension: V1VRMSchema.VRMCVRM | undefined;
  private _v0Extension: V0VRM.VRM | undefined;

  /**
   * Populated in `onReady()`. The top-level `loadVrmAsync` reads this
   * after the load promise resolves. `null` means the file is a plain
   * glTF that does not contain VRM data.
   */
  public runtime: VRMRuntime | null = null;

  public constructor(loader: GLTFLoader, options: VRMCoreLoaderExtensionOptions = {}) {
    this._loader = loader;
    this._options = options;
  }

  public dispose(): void {
    this._v1Extension = undefined;
    this._v0Extension = undefined;
  }

  public onLoading(): void {
    const extensions = this._loader.gltf.extensions;
    if (!extensions) return;

    const v1 = extensions[NAME] as V1VRMSchema.VRMCVRM | undefined;
    if (v1) {
      const specVersion = v1.specVersion;
      if (!POSSIBLE_SPEC_VERSIONS.has(specVersion)) {
        console.warn(`VRMCoreLoaderExtension: Unknown VRMC_vrm specVersion "${specVersion}"`);
        return;
      }
      this._v1Extension = v1;
      return;
    }

    const v0 = extensions['VRM'] as V0VRM.VRM | undefined;
    if (v0) {
      this._v0Extension = v0;
    }
  }

  public onReady(): void {
    if (!this._v1Extension && !this._v0Extension) {
      this.runtime = null;
      return;
    }
    const meta = this._buildMeta();
    const humanoid = this._buildHumanoid();
    const expressionManager = this._buildExpressionManager();
    const firstPerson = humanoid != null ? this._buildFirstPerson(humanoid) : null;
    const lookAt = humanoid != null ? this._buildLookAt(humanoid, expressionManager) : null;
    this.runtime = { meta, humanoid, expressionManager, firstPerson, lookAt };
  }

  // ──────────────────────────── humanoid ────────────────────────────

  private _buildHumanoid(): VRMHumanoid | null {
    if (this._v1Extension) return this._buildHumanoidV1(this._v1Extension);
    if (this._v0Extension) return this._buildHumanoidV0(this._v0Extension);
    return null;
  }

  private _buildHumanoidV1(extension: V1VRMSchema.VRMCVRM): VRMHumanoid | null {
    const schemaHumanoid = extension.humanoid;
    if (!schemaHumanoid?.humanBones) return null;

    const existsPreviousThumbName =
      (schemaHumanoid.humanBones as Record<string, unknown>).leftThumbIntermediate != null ||
      (schemaHumanoid.humanBones as Record<string, unknown>).rightThumbIntermediate != null;

    const humanBones: Partial<VRMHumanBones> = {};

    Object.entries(schemaHumanoid.humanBones).forEach(([boneNameString, schemaHumanBone]) => {
      let boneName = boneNameString as V1VRMSchema.HumanoidHumanBoneName;
      const index = schemaHumanBone.node;

      if (existsPreviousThumbName) {
        const remapped = thumbBoneNameMap[boneName];
        if (remapped != null) boneName = remapped;
      }

      const node = this._resolveNode(index);
      if (node == null) {
        console.warn(`VRMCoreLoaderExtension: humanoid bone ${boneName} (index=${index}) does not exist`);
        return;
      }

      humanBones[boneName] = { node };
    });

    return this._finalizeHumanoid(humanBones);
  }

  private _buildHumanoidV0(extension: V0VRM.VRM): VRMHumanoid | null {
    const schemaHumanoid = extension.humanoid;
    if (!schemaHumanoid?.humanBones) return null;

    const humanBones: Partial<VRMHumanBones> = {};

    schemaHumanoid.humanBones.forEach((bone) => {
      const boneName = bone.bone;
      const index = bone.node;
      if (boneName == null || index == null) return;

      const node = this._resolveNode(index);
      if (node == null) {
        console.warn(`VRMCoreLoaderExtension: humanoid bone ${boneName} (index=${index}) does not exist`);
        return;
      }

      const remapped = thumbBoneNameMap[boneName];
      const finalName = (remapped ?? boneName) as V1VRMSchema.HumanoidHumanBoneName;

      // VRM 0.x permits multiple bone entries for one logical bone — keep the first.
      if (humanBones[finalName] != null) {
        console.warn(`VRMCoreLoaderExtension: duplicate bone entry for ${finalName} (index=${index}); ignoring`);
        return;
      }

      humanBones[finalName] = { node };
    });

    return this._finalizeHumanoid(humanBones);
  }

  private _finalizeHumanoid(humanBones: Partial<VRMHumanBones>): VRMHumanoid {
    const missing = Object.values(VRMRequiredHumanBoneName).filter((n) => humanBones[n] == null);
    if (missing.length > 0) {
      throw new Error(`VRMCoreLoaderExtension: required humanoid bones missing: ${missing.join(', ')}`);
    }

    const humanoid = new VRMHumanoid(humanBones as VRMHumanBones, this._loader.babylonScene, {
      autoUpdateHumanBones: this._options.autoUpdateHumanBones,
    });

    return humanoid;
  }

  // ────────────────────────────── meta ──────────────────────────────

  private _buildMeta(): VRMMeta | null {
    if (this._v1Extension) return this._buildMetaV1(this._v1Extension);
    if (this._v0Extension) return this._buildMetaV0(this._v0Extension);
    return null;
  }

  private _buildMetaV1(extension: V1VRMSchema.VRMCVRM): VRM1Meta | null {
    const m = extension.meta;
    if (!m) return null;

    return {
      metaVersion: '1',
      name: m.name,
      version: m.version,
      authors: m.authors,
      copyrightInformation: m.copyrightInformation,
      contactInformation: m.contactInformation,
      references: m.references,
      thirdPartyLicenses: m.thirdPartyLicenses,
      // Thumbnail extraction deferred — see M2/M3 if a use-case appears.
      licenseUrl: m.licenseUrl,
      avatarPermission: m.avatarPermission,
      allowExcessivelyViolentUsage: m.allowExcessivelyViolentUsage,
      allowExcessivelySexualUsage: m.allowExcessivelySexualUsage,
      commercialUsage: m.commercialUsage,
      allowPoliticalOrReligiousUsage: m.allowPoliticalOrReligiousUsage,
      allowAntisocialOrHateUsage: m.allowAntisocialOrHateUsage,
      creditNotation: m.creditNotation,
      allowRedistribution: m.allowRedistribution,
      modification: m.modification,
      otherLicenseUrl: m.otherLicenseUrl,
    };
  }

  private _buildMetaV0(extension: V0VRM.VRM): VRM0Meta | null {
    const m = extension.meta;
    if (!m) return null;

    return {
      metaVersion: '0',
      allowedUserName: m.allowedUserName,
      author: m.author,
      commercialUssageName: m.commercialUssageName,
      contactInformation: m.contactInformation,
      licenseName: m.licenseName,
      otherLicenseUrl: m.otherLicenseUrl,
      otherPermissionUrl: m.otherPermissionUrl,
      reference: m.reference,
      sexualUssageName: m.sexualUssageName,
      title: m.title,
      version: m.version,
      violentUssageName: m.violentUssageName,
      // Thumbnail texture deferred.
    };
  }

  // ──────────────────────────── expressions ─────────────────────────

  private _buildExpressionManager(): VRMExpressionManager | null {
    if (this._v1Extension) return this._buildExpressionManagerV1(this._v1Extension);
    // VRM 0.x BlendShape support is deferred — needs the v0compat layer
    // (M7) to remap to the VRMC_vrm 1.0 shape.
    return null;
  }

  private _buildExpressionManagerV1(extension: V1VRMSchema.VRMCVRM): VRMExpressionManager | null {
    const expressionsSchema = extension.expressions;
    if (!expressionsSchema) return null;

    const manager = new VRMExpressionManager();

    const presets = expressionsSchema.preset ?? {};
    for (const [presetName, schema] of Object.entries(presets)) {
      if (schema == null) continue;
      const expr = this._buildExpression(presetName, schema);
      if (expr != null) manager.registerExpression(expr);
    }

    const customs = expressionsSchema.custom ?? {};
    for (const [customName, schema] of Object.entries(customs)) {
      if (schema == null) continue;
      const expr = this._buildExpression(customName, schema);
      if (expr != null) manager.registerExpression(expr);
    }

    return manager;
  }

  private _buildExpression(expressionName: string, schema: V1VRMSchema.Expression): VRMExpression | null {
    const expr = new VRMExpression(expressionName);
    expr.isBinary = schema.isBinary ?? false;
    expr.overrideBlink = schema.overrideBlink ?? 'none';
    expr.overrideLookAt = schema.overrideLookAt ?? 'none';
    expr.overrideMouth = schema.overrideMouth ?? 'none';

    for (const bind of schema.morphTargetBinds ?? []) {
      const primitives = this._resolvePrimitives(bind.node);
      if (primitives == null || primitives.length === 0) {
        console.warn(
          `VRMCoreLoaderExtension: expression "${expressionName}" references node ${bind.node} with no primitive meshes`,
        );
        continue;
      }
      expr.addBind(
        new VRMExpressionMorphTargetBind({
          primitives,
          index: bind.index,
          weight: bind.weight ?? 1.0,
        }),
      );
    }

    for (const bind of schema.materialColorBinds ?? []) {
      const materials = this._resolveBabylonMaterials(bind.material);
      if (materials.length === 0) continue;
      const targetValue = new Color3(bind.targetValue[0] ?? 0, bind.targetValue[1] ?? 0, bind.targetValue[2] ?? 0);
      const targetAlpha = bind.targetValue[3] ?? 1.0;
      for (const material of materials) {
        expr.addBind(
          new VRMExpressionMaterialColorBind({
            material,
            type: bind.type as VRMExpressionMaterialColorType,
            targetValue: targetValue.clone(),
            targetAlpha,
          }),
        );
      }
    }

    for (const bind of schema.textureTransformBinds ?? []) {
      const materials = this._resolveBabylonMaterials(bind.material);
      if (materials.length === 0) continue;
      const offset = bind.offset ? new Vector2(bind.offset[0] ?? 0, bind.offset[1] ?? 0) : new Vector2(0, 0);
      const scale = bind.scale ? new Vector2(bind.scale[0] ?? 1, bind.scale[1] ?? 1) : new Vector2(1, 1);
      for (const material of materials) {
        expr.addBind(
          new VRMExpressionTextureTransformBind({
            material,
            offset: offset.clone(),
            scale: scale.clone(),
          }),
        );
      }
    }

    return expr;
  }

  // ─────────────────────────────── lookAt ───────────────────────────

  private _buildLookAt(humanoid: VRMHumanoid, expressionManager: VRMExpressionManager | null): VRMLookAt | null {
    if (this._v1Extension) return this._buildLookAtV1(this._v1Extension, humanoid, expressionManager);
    if (this._v0Extension) return this._buildLookAtV0(this._v0Extension, humanoid, expressionManager);
    return null;
  }

  private _buildLookAtV1(
    extension: V1VRMSchema.VRMCVRM,
    humanoid: VRMHumanoid,
    expressionManager: VRMExpressionManager | null,
  ): VRMLookAt | null {
    const schema = extension.lookAt;
    if (!schema) return null;

    const type = schema.type ?? 'bone';
    const defaultOutputScale = type === 'expression' ? 1.0 : 10.0;

    const rangeMapHorizontalInner = importRangeMap(schema.rangeMapHorizontalInner, defaultOutputScale);
    const rangeMapHorizontalOuter = importRangeMap(schema.rangeMapHorizontalOuter, defaultOutputScale);
    const rangeMapVerticalDown = importRangeMap(schema.rangeMapVerticalDown, defaultOutputScale);
    const rangeMapVerticalUp = importRangeMap(schema.rangeMapVerticalUp, defaultOutputScale);

    let applier: VRMLookAtApplier;
    if (type === 'expression') {
      if (expressionManager == null) {
        console.warn('VRMCoreLoaderExtension: lookAt type=expression but no expressionManager — falling back to bone');
        applier = new VRMLookAtBoneApplier(
          humanoid,
          rangeMapHorizontalInner,
          rangeMapHorizontalOuter,
          rangeMapVerticalDown,
          rangeMapVerticalUp,
        );
      } else {
        applier = new VRMLookAtExpressionApplier(
          expressionManager,
          rangeMapHorizontalInner,
          rangeMapHorizontalOuter,
          rangeMapVerticalDown,
          rangeMapVerticalUp,
        );
      }
    } else {
      applier = new VRMLookAtBoneApplier(
        humanoid,
        rangeMapHorizontalInner,
        rangeMapHorizontalOuter,
        rangeMapVerticalDown,
        rangeMapVerticalUp,
      );
    }

    const lookAt = new VRMLookAt(humanoid, applier);
    if (schema.offsetFromHeadBone) {
      lookAt.offsetFromHeadBone.set(
        schema.offsetFromHeadBone[0] ?? 0,
        schema.offsetFromHeadBone[1] ?? 0.06,
        schema.offsetFromHeadBone[2] ?? 0,
      );
    }

    return lookAt;
  }

  private _buildLookAtV0(
    extension: V0VRM.VRM,
    humanoid: VRMHumanoid,
    expressionManager: VRMExpressionManager | null,
  ): VRMLookAt | null {
    const fp = extension.firstPerson;
    if (!fp) return null;

    const typeName = fp.lookAtTypeName;
    const isExpression = typeName === 'BlendShape';
    const defaultOutputScale = isExpression ? 1.0 : 10.0;

    const horizontalInner = importV0RangeMap(fp.lookAtHorizontalInner, defaultOutputScale);
    const horizontalOuter = importV0RangeMap(fp.lookAtHorizontalOuter, defaultOutputScale);
    const verticalDown = importV0RangeMap(fp.lookAtVerticalDown, defaultOutputScale);
    const verticalUp = importV0RangeMap(fp.lookAtVerticalUp, defaultOutputScale);

    let applier: VRMLookAtApplier;
    if (isExpression && expressionManager != null) {
      applier = new VRMLookAtExpressionApplier(
        expressionManager,
        horizontalInner,
        horizontalOuter,
        verticalDown,
        verticalUp,
      );
    } else {
      applier = new VRMLookAtBoneApplier(humanoid, horizontalInner, horizontalOuter, verticalDown, verticalUp);
    }

    const lookAt = new VRMLookAt(humanoid, applier);
    // VRM 0.x avatars look down -Z by convention.
    lookAt.faceFront.set(0, 0, -1);
    if (fp.firstPersonBoneOffset) {
      lookAt.offsetFromHeadBone.set(
        fp.firstPersonBoneOffset.x ?? 0,
        fp.firstPersonBoneOffset.y ?? 0.06,
        fp.firstPersonBoneOffset.z ?? 0,
      );
    }
    return lookAt;
  }

  // ──────────────────────────── firstPerson ─────────────────────────

  private _buildFirstPerson(humanoid: VRMHumanoid): VRMFirstPerson | null {
    if (this._v1Extension) return this._buildFirstPersonV1(this._v1Extension, humanoid);
    if (this._v0Extension) return this._buildFirstPersonV0(this._v0Extension, humanoid);
    return null;
  }

  private _buildFirstPersonV1(extension: V1VRMSchema.VRMCVRM, humanoid: VRMHumanoid): VRMFirstPerson | null {
    const fpSchema = extension.firstPerson;
    const annotationByNode: Record<number, VRMFirstPersonMeshAnnotationType> = {};
    for (const a of fpSchema?.meshAnnotations ?? []) {
      annotationByNode[a.node] = a.type;
    }

    const annotations = this._collectMeshAnnotations(annotationByNode);
    return new VRMFirstPerson(humanoid, annotations);
  }

  private _buildFirstPersonV0(extension: V0VRM.VRM, humanoid: VRMHumanoid): VRMFirstPerson | null {
    const v0Annotations = extension.firstPerson?.meshAnnotations ?? [];
    const json = this._loader.gltf;
    const annotationByNode: Record<number, VRMFirstPersonMeshAnnotationType> = {};

    // VRM 0.x annotations key by mesh index, not node index. Map mesh
    // → node by walking gltf.nodes once.
    const nodeByMesh: Record<number, number> = {};
    if (json.nodes) {
      for (let i = 0; i < json.nodes.length; i++) {
        const meshIndex = json.nodes[i]?.mesh;
        if (typeof meshIndex === 'number') nodeByMesh[meshIndex] = i;
      }
    }

    for (const a of v0Annotations) {
      const meshIndex = a.mesh;
      if (typeof meshIndex !== 'number') continue;
      const nodeIndex = nodeByMesh[meshIndex];
      if (nodeIndex == null) continue;
      annotationByNode[nodeIndex] = mapV0FlagToType(a.firstPersonFlag);
    }

    const annotations = this._collectMeshAnnotations(annotationByNode);
    return new VRMFirstPerson(humanoid, annotations);
  }

  /**
   * Walk every glTF node that has primitives; pair each with the
   * annotation type from the schema (defaulting to `'auto'`).
   */
  private _collectMeshAnnotations(
    annotationByNode: Record<number, VRMFirstPersonMeshAnnotationType>,
  ): VRMFirstPersonMeshAnnotation[] {
    const nodes = this._loader.gltf.nodes;
    if (!nodes) return [];

    const out: VRMFirstPersonMeshAnnotation[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i] as INode | undefined;
      const meshes = node?._primitiveBabylonMeshes;
      if (!meshes || meshes.length === 0) continue;
      const type = annotationByNode[i] ?? 'auto';
      out.push({ meshes, type });
    }
    return out;
  }

  // ───────────────────────────── helpers ────────────────────────────

  private _resolveNode(index: number) {
    const nodes = this._loader.gltf.nodes;
    if (!nodes) return null;
    const node = nodes[index] as INode | undefined;
    return node?._babylonTransformNode ?? null;
  }

  /**
   * Returns every Babylon `AbstractMesh` corresponding to the glTF
   * node's mesh primitives. A multi-primitive mesh shows up as multiple
   * Babylon meshes here — see plan Risk #2 (morph fan-out).
   */
  private _resolvePrimitives(nodeIndex: number): AbstractMesh[] | null {
    const nodes = this._loader.gltf.nodes;
    if (!nodes) return null;
    const node = nodes[nodeIndex] as INode | undefined;
    return node?._primitiveBabylonMeshes ?? null;
  }

  /**
   * Returns every Babylon `Material` instantiated for the given glTF
   * material index. The loader stores instances per draw mode so a
   * single glTF material can map to multiple Babylon materials when
   * referenced by mixed-topology primitives.
   */
  private _resolveBabylonMaterials(materialIndex: number): Material[] {
    const materials = this._loader.gltf.materials;
    if (!materials) return [];
    const m = materials[materialIndex] as IMaterial | undefined;
    if (m?._data == null) return [];
    const out: Material[] = [];
    for (const drawMode of Object.keys(m._data)) {
      const entry = m._data[Number(drawMode)];
      if (entry?.babylonMaterial != null) out.push(entry.babylonMaterial);
    }
    return out;
  }
}

/**
 * Map a VRM 0.x `firstPersonFlag` enum value to the 1.0 annotation
 * type. Unknown values fall through to `'auto'`.
 */
/**
 * Build a VRMLookAtRangeMap from a v1 schema entry. Clamps
 * `inputMaxValue` to ≥ 0.01 — the spec doesn't allow zero, and the
 * mapping divides by it.
 */
function importRangeMap(schema: V1VRMSchema.LookAtRangeMap | undefined, defaultOutputScale: number): VRMLookAtRangeMap {
  const inputMax = Math.max(schema?.inputMaxValue ?? 90.0, 0.01);
  const outputScale = schema?.outputScale ?? defaultOutputScale;
  return new VRMLookAtRangeMap(inputMax, outputScale);
}

/**
 * VRM 0.x range curves are `{ curve, xRange, yRange }`. We only honor
 * xRange/yRange, mapping linearly — VRM 1.0 dropped the curve.
 */
function importV0RangeMap(
  schema: { xRange?: number; yRange?: number } | undefined,
  defaultOutputScale: number,
): VRMLookAtRangeMap {
  const inputMax = Math.max(schema?.xRange ?? 90.0, 0.01);
  const outputScale = schema?.yRange ?? defaultOutputScale;
  return new VRMLookAtRangeMap(inputMax, outputScale);
}

function mapV0FlagToType(flag: string | undefined): VRMFirstPersonMeshAnnotationType {
  switch (flag) {
    case 'FirstPersonOnly':
      return 'firstPersonOnly';
    case 'ThirdPersonOnly':
      return 'thirdPersonOnly';
    case 'Both':
      return 'both';
    case 'Auto':
    default:
      return 'auto';
  }
}
