import { Color3, Material, Scene } from '@babylonjs/core';
import type { AbstractMesh, BaseTexture, IDisposable } from '@babylonjs/core';
import type { IGLTFLoaderExtension } from '@babylonjs/loaders/glTF/glTFFileLoader';
import type { GLTFLoader } from '@babylonjs/loaders/glTF/2.0/glTFLoader';
import type { IMaterial, ITextureInfo } from '@babylonjs/loaders/glTF/2.0/glTFLoaderInterfaces';
import type * as VRMCMToonSchema from '@pixiv/types-vrmc-materials-mtoon-1.0';
import { MToonMaterial } from './MToonMaterial';
import type { MToonMaterialOutlineWidthMode } from './MToonMaterialOutlineWidthMode';
import type { MToonMaterialDebugMode } from './MToonMaterialDebugMode';

const NAME = 'VRMC_materials_mtoon';
const POSSIBLE_SPEC_VERSIONS = new Set(['1.0', '1.0-beta']);

/**
 * Babylon `IGLTFLoaderExtension` for VRMC_materials_mtoon — Phase A.0.
 *
 * Substitutes Babylon's default PBR material with `MToonMaterial`
 * (also a PBR subclass) and copies every MToon JSON parameter onto
 * the material so expression binds and HDR-emissive integration line
 * up. The actual toon shader pass is not wired in this milestone.
 */
export class MToonMaterialLoaderExtension implements IGLTFLoaderExtension, IDisposable {
  public readonly name: string = NAME;
  public enabled: boolean = true;

  private _loader: GLTFLoader;

  /** Loaded MToon materials, keyed by glTF material index. */
  public readonly materials = new Map<number, MToonMaterial>();

  public constructor(loader: GLTFLoader) {
    this._loader = loader;
  }

  public dispose(): void {
    this.materials.clear();
  }

  /**
   * Babylon's loader calls this for every glTF material. We claim
   * materials whose extension list mentions VRMC_materials_mtoon and
   * delegate everything else back to the default behavior.
   */
  // eslint-disable-next-line @typescript-eslint/naming-convention
  public _loadMaterialAsync(
    context: string,
    material: IMaterial,
    babylonMesh: AbstractMesh | null,
    babylonDrawMode: number,
    assign: (babylonMaterial: Material) => void,
  ): Promise<Material> | null {
    const ext = material.extensions?.[NAME] as VRMCMToonSchema.VRMCMaterialsMToon | undefined;
    if (ext == null) return null;

    if (ext.specVersion != null && !POSSIBLE_SPEC_VERSIONS.has(ext.specVersion)) {
      console.warn(`MToonMaterialLoaderExtension: unknown specVersion "${ext.specVersion}"`);
      return null;
    }

    const scene = this._loader.babylonScene as Scene;
    const matName = material.name ?? `MToonMaterial_${material.index ?? '?'}`;
    const mtoon = new MToonMaterial(matName, scene);

    // Let Babylon's default loader populate the standard PBR fields
    // (albedoColor, albedoTexture, normalTexture, emissiveTexture,
    // alphaCutOff, transparency mode, etc.). After it finishes, we
    // overlay the MToon-specific fields from the extension JSON.
    return this._loader.loadMaterialPropertiesAsync(context, material, mtoon).then(() => {
      this._applyMToonExtension(mtoon, ext);
      if (material.index != null) this.materials.set(material.index, mtoon);
      // `babylonDrawMode` / `babylonMesh` become relevant in A.1
      // when we duplicate the mesh for the outline pass.
      void babylonDrawMode;
      void babylonMesh;
      assign(mtoon);
      return mtoon as Material;
    });
  }

  // ───────────────────────────── helpers ────────────────────────────

  private _applyMToonExtension(m: MToonMaterial, ext: VRMCMToonSchema.VRMCMaterialsMToon): void {
    if (ext.transparentWithZWrite != null) m.transparentWithZWrite = ext.transparentWithZWrite;
    if (ext.transparentWithZWrite === true) m.forceDepthWrite = true;

    if (ext.shadeColorFactor != null) m.shadeColorFactor = vec3(ext.shadeColorFactor);
    if (ext.shadeMultiplyTexture != null) {
      m.shadeMultiplyTexture = this._resolveTexture(ext.shadeMultiplyTexture);
    }

    if (ext.shadingShiftFactor != null) m.shadingShiftFactor = ext.shadingShiftFactor;
    if (ext.shadingShiftTexture != null) {
      m.shadingShiftTexture = this._resolveTexture(ext.shadingShiftTexture);
      if (ext.shadingShiftTexture.scale != null) m.shadingShiftTextureScale = ext.shadingShiftTexture.scale;
    }
    if (ext.shadingToonyFactor != null) m.shadingToonyFactor = ext.shadingToonyFactor;
    if (ext.giEqualizationFactor != null) m.giEqualizationFactor = ext.giEqualizationFactor;

    if (ext.matcapFactor != null) m.matcapFactor = vec3(ext.matcapFactor);
    if (ext.matcapTexture != null) m.matcapTexture = this._resolveTexture(ext.matcapTexture);

    if (ext.parametricRimColorFactor != null) m.parametricRimColorFactor = vec3(ext.parametricRimColorFactor);
    if (ext.rimMultiplyTexture != null) m.rimMultiplyTexture = this._resolveTexture(ext.rimMultiplyTexture);
    if (ext.rimLightingMixFactor != null) m.rimLightingMixFactor = ext.rimLightingMixFactor;
    if (ext.parametricRimFresnelPowerFactor != null)
      m.parametricRimFresnelPowerFactor = ext.parametricRimFresnelPowerFactor;
    if (ext.parametricRimLiftFactor != null) m.parametricRimLiftFactor = ext.parametricRimLiftFactor;

    if (ext.outlineWidthMode != null) m.outlineWidthMode = ext.outlineWidthMode as MToonMaterialOutlineWidthMode;
    if (ext.outlineWidthFactor != null) m.outlineWidthFactor = ext.outlineWidthFactor;
    if (ext.outlineWidthMultiplyTexture != null) {
      m.outlineWidthMultiplyTexture = this._resolveTexture(ext.outlineWidthMultiplyTexture);
    }
    if (ext.outlineColorFactor != null) m.outlineColorFactor = vec3(ext.outlineColorFactor);
    if (ext.outlineLightingMixFactor != null) m.outlineLightingMixFactor = ext.outlineLightingMixFactor;

    if (ext.uvAnimationMaskTexture != null) m.uvAnimationMaskTexture = this._resolveTexture(ext.uvAnimationMaskTexture);
    if (ext.uvAnimationScrollXSpeedFactor != null) m.uvAnimationScrollXSpeedFactor = ext.uvAnimationScrollXSpeedFactor;
    if (ext.uvAnimationScrollYSpeedFactor != null) m.uvAnimationScrollYSpeedFactor = ext.uvAnimationScrollYSpeedFactor;
    if (ext.uvAnimationRotationSpeedFactor != null)
      m.uvAnimationRotationSpeedFactor = ext.uvAnimationRotationSpeedFactor;

    const debug = (ext as { debugMode?: string }).debugMode;
    if (debug != null) m.mtoonDebugMode = debug as MToonMaterialDebugMode;
  }

  private _resolveTexture(info: { index?: number } | undefined): BaseTexture | null {
    if (info == null) return null;
    const idx = (info as VRMCMToonSchema.MaterialsMToonTextureInfo).index;
    if (idx == null) return null;

    const textures = this._loader.gltf.textures;
    if (textures == null) return null;
    const tex = textures[idx];
    if (tex == null) return null;

    // Babylon glTF loader stashes loaded BaseTextures on the texture
    // entry under the (underscore-prefixed) `_data` key once they've
    // been requested. We read it via index access so the lint
    // naming-convention rule is satisfied.
    const cache = (tex as unknown as Record<string, Record<string, BaseTexture | undefined> | undefined>)['_data'];
    if (cache == null) return null;
    for (const key of Object.keys(cache)) {
      const value = cache[key];
      if (value != null) return value;
    }
    return null;
  }
}

function vec3(arr: number[]): Color3 {
  return new Color3(arr[0] ?? 0, arr[1] ?? 0, arr[2] ?? 0);
}

// Re-export for the registration helper.
export type { ITextureInfo };
