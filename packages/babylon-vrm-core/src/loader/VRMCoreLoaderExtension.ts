import type * as V0VRM from '@pixiv/types-vrm-0.0';
import type * as V1VRMSchema from '@pixiv/types-vrmc-vrm-1.0';
import type { IDisposable } from '@babylonjs/core';
import type { IGLTFLoaderExtension } from '@babylonjs/loaders/glTF/glTFFileLoader';
import type { GLTFLoader } from '@babylonjs/loaders/glTF/2.0/glTFLoader';
import type { INode } from '@babylonjs/loaders/glTF/2.0/glTFLoaderInterfaces';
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
    this.runtime = { meta, humanoid };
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

  // ───────────────────────────── helpers ────────────────────────────

  private _resolveNode(index: number) {
    const nodes = this._loader.gltf.nodes;
    if (!nodes) return null;
    const node = nodes[index] as INode | undefined;
    return node?._babylonTransformNode ?? null;
  }
}
