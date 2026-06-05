import type { IDisposable } from '@babylonjs/core';
import type { IGLTFLoaderExtension } from '@babylonjs/loaders/glTF/glTFFileLoader';
import type { GLTFLoader } from '@babylonjs/loaders/glTF/2.0/glTFLoader';
import type { IMaterial } from '@babylonjs/loaders/glTF/2.0/glTFLoaderInterfaces';
import type { Material as V0Material, VRM as V0VRM } from '@pixiv/types-vrm-0.0';
import type * as V1MToonSchema from '@pixiv/types-vrmc-materials-mtoon-1.0';
import { gammaEOTF } from './utils/gammaEOTF';

const NAME = 'VRMMaterialsV0CompatLoaderExtension';

/**
 * Rewrites a VRM 0.x glTF in-place so that subsequent extensions
 * (notably `VRMC_materials_mtoon`) see the asset as if it had been
 * authored against VRM 1.0.
 *
 * Babylon counterpart of three-vrm's `VRMMaterialsV0CompatPlugin`.
 * The body of the conversion is engine-agnostic — only the host
 * lifecycle hook differs (three's `beforeRoot()` ≈ Babylon's
 * `onLoading()`, both run after JSON parse but before material
 * instantiation).
 *
 * Note: `onLoading` mutating `loader.gltf` is not part of Babylon's
 * public contract, but it works in practice and is the same trick
 * used by built-in extensions like `KHR_materials_variants`. If the
 * loader stops accepting JSON mutation we'll need to switch to a
 * pre-load preprocessor (parse → rewrite → repackage → load).
 */
export class VRMMaterialsV0CompatLoaderExtension implements IGLTFLoaderExtension, IDisposable {
  // The extension must be enabled even when the document does not
  // declare it in `extensionsUsed` — VRM 0.x files don't list a
  // VRMC_materials_v0compat extension; the rewrite is implicit.
  public readonly name = NAME;
  public enabled = true;
  /** Run before VRMC_materials_mtoon and friends so they see V1 input. */
  public order = -100;

  private _loader: GLTFLoader;

  /** v0 render queue → v1 offset, for Transparent (no z-write) materials. */
  private readonly _renderQueueMapTransparent = new Map<number, number>();
  /** Same for TransparentZWrite. */
  private readonly _renderQueueMapTransparentZWrite = new Map<number, number>();

  public constructor(loader: GLTFLoader) {
    this._loader = loader;

    // KHR_texture_transform is what we lower v0's `_MainTex_ST` into.
    // It must be in `extensionsUsed` before any other extension reads
    // it; pushing in the constructor (not onLoading) matches three-vrm.
    const json = this._loader.gltf;
    json.extensionsUsed = json.extensionsUsed ?? [];
    if (json.extensionsUsed.indexOf('KHR_texture_transform') === -1) {
      json.extensionsUsed.push('KHR_texture_transform');
    }
  }

  public dispose(): void {
    this._renderQueueMapTransparent.clear();
    this._renderQueueMapTransparentZWrite.clear();
  }

  public onLoading(): void {
    const json = this._loader.gltf;
    const v0 = json.extensions?.['VRM'] as V0VRM | undefined;
    const props = v0?.materialProperties;
    if (!props) return;

    this._populateRenderQueueMap(props);

    // Make sure VRMC_materials_mtoon ends up in extensionsUsed so the
    // MToon loader extension picks the rewritten materials up.
    json.extensionsUsed = json.extensionsUsed ?? [];
    if (json.extensionsUsed.indexOf('VRMC_materials_mtoon') === -1) {
      json.extensionsUsed.push('VRMC_materials_mtoon');
    }

    props.forEach((mat, i) => {
      const def = json.materials?.[i];
      if (def == null) {
        console.warn(`${NAME}: materialProperties references materials[${i}] but it doesn't exist`);
        return;
      }

      if (mat.shader === 'VRM/MToon') {
        json.materials![i] = this._parseMToon(mat, def) as unknown as IMaterial;
      } else if (mat.shader?.startsWith('VRM/Unlit')) {
        json.materials![i] = this._parseUnlit(mat, def) as unknown as IMaterial;
      } else if (mat.shader === 'VRM_USE_GLTFSHADER') {
        // Already a valid PBR-style material. Leave it alone.
      } else {
        console.warn(`${NAME}: unknown shader "${mat.shader}"`);
      }
    });
  }

  // ───────────────────────── per-material ──────────────────────────

  private _parseMToon(mat: V0Material, def: object): object {
    const isTransparent = mat.keywordMap?.['_ALPHABLEND_ON'] ?? false;
    const enabledZWrite = mat.floatProperties?.['_ZWrite'] === 1;
    const transparentWithZWrite = enabledZWrite && Boolean(isTransparent);

    const renderQueueOffsetNumber = this._parseRenderQueue(mat);
    const isCutoff = Boolean(mat.keywordMap?.['_ALPHATEST_ON']);
    const alphaMode = isTransparent ? 'BLEND' : isCutoff ? 'MASK' : 'OPAQUE';
    const alphaCutoff = isCutoff ? (mat.floatProperties?.['_Cutoff'] ?? 0.5) : undefined;
    const cullMode = mat.floatProperties?.['_CullMode'] ?? 2;
    const doubleSided = cullMode === 0;

    const tt = this._portTextureTransform(mat);
    const baseColorFactor = (mat.vectorProperties?.['_Color'] ?? [1, 1, 1, 1]).map((v: number, i: number) =>
      i === 3 ? v : gammaEOTF(v),
    );
    const baseColorTexture = pickTexture(mat, '_MainTex', tt);
    const normalTexture = pickTextureWithScale(mat, '_BumpMap', '_BumpScale', tt, 1.0);
    const emissiveFactor = (mat.vectorProperties?.['_EmissionColor'] ?? [0, 0, 0, 1]).map(gammaEOTF);
    const emissiveTexture = pickTexture(mat, '_EmissionMap', tt);

    const shadeColorFactor = (mat.vectorProperties?.['_ShadeColor'] ?? [0.97, 0.81, 0.86, 1]).map(gammaEOTF);
    const shadeMultiplyTexture = pickTexture(mat, '_ShadeTexture', tt);

    let shadingShiftFactor = mat.floatProperties?.['_ShadeShift'] ?? 0;
    let shadingToonyFactor = mat.floatProperties?.['_ShadeToony'] ?? 0.9;
    shadingToonyFactor = lerp(shadingToonyFactor, 1.0, 0.5 + 0.5 * shadingShiftFactor);
    shadingShiftFactor = -shadingShiftFactor - (1.0 - shadingToonyFactor);

    const giIntensity = mat.floatProperties?.['_IndirectLightIntensity'] ?? 0.1;
    const giEqualizationFactor = giIntensity ? 1.0 - giIntensity : undefined;

    const matcapTextureIndex = mat.textureProperties?.['_SphereAdd'];
    const matcapFactor = matcapTextureIndex != null ? [1, 1, 1] : undefined;
    const matcapTexture = matcapTextureIndex != null ? { index: matcapTextureIndex } : undefined;

    const rimLightingMixFactor = mat.floatProperties?.['_RimLightingMix'] ?? 0;
    const rimMultiplyTexture = pickTexture(mat, '_RimTexture', tt);
    const parametricRimColorFactor = (mat.vectorProperties?.['_RimColor'] ?? [0, 0, 0, 1]).map(gammaEOTF);
    const parametricRimFresnelPowerFactor = mat.floatProperties?.['_RimFresnelPower'] ?? 1;
    const parametricRimLiftFactor = mat.floatProperties?.['_RimLift'] ?? 0;

    const outlineWidthMode = (['none', 'worldCoordinates', 'screenCoordinates'][
      mat.floatProperties?.['_OutlineWidthMode'] ?? 0
    ] ?? 'none') as V1MToonSchema.MaterialsMToonOutlineWidthMode;

    // v0 outlineWidthFactor is in centimetres.
    const outlineWidthFactor = 0.01 * (mat.floatProperties?.['_OutlineWidth'] ?? 0);
    const outlineWidthMultiplyTexture = pickTexture(mat, '_OutlineWidthTexture', tt);
    const outlineColorFactor = (mat.vectorProperties?.['_OutlineColor'] ?? [0, 0, 0]).map(gammaEOTF);
    const outlineColorMode = mat.floatProperties?.['_OutlineColorMode'] ?? 0;
    const outlineLightingMixFactor =
      outlineColorMode === 1 ? (mat.floatProperties?.['_OutlineLightingMix'] ?? 1.0) : 0.0;

    const uvAnimationMaskTexture = pickTexture(mat, '_UvAnimMaskTexture', tt);
    const uvAnimationScrollXSpeedFactor = mat.floatProperties?.['_UvAnimScrollX'] ?? 0;
    let uvAnimationScrollYSpeedFactor = mat.floatProperties?.['_UvAnimScrollY'] ?? 0;
    if (uvAnimationScrollYSpeedFactor != null) uvAnimationScrollYSpeedFactor = -uvAnimationScrollYSpeedFactor;
    const uvAnimationRotationSpeedFactor = mat.floatProperties?.['_UvAnimRotation'] ?? 0;

    const mtoon: V1MToonSchema.VRMCMaterialsMToon = {
      specVersion: '1.0',
      transparentWithZWrite,
      renderQueueOffsetNumber,
      shadeColorFactor,
      shadeMultiplyTexture,
      shadingShiftFactor,
      shadingToonyFactor,
      giEqualizationFactor,
      matcapFactor,
      matcapTexture,
      rimLightingMixFactor,
      rimMultiplyTexture,
      parametricRimColorFactor,
      parametricRimFresnelPowerFactor,
      parametricRimLiftFactor,
      outlineWidthMode,
      outlineWidthFactor,
      outlineWidthMultiplyTexture,
      outlineColorFactor,
      outlineLightingMixFactor,
      uvAnimationMaskTexture,
      uvAnimationScrollXSpeedFactor,
      uvAnimationScrollYSpeedFactor,
      uvAnimationRotationSpeedFactor,
    };

    return {
      ...def,
      pbrMetallicRoughness: { baseColorFactor, baseColorTexture },
      normalTexture,
      emissiveTexture,
      emissiveFactor,
      alphaMode,
      alphaCutoff,
      doubleSided,
      // eslint-disable-next-line @typescript-eslint/naming-convention
      extensions: { VRMC_materials_mtoon: mtoon },
    };
  }

  private _parseUnlit(mat: V0Material, def: object): object {
    const isTransparentZWrite = mat.shader === 'VRM/UnlitTransparentZWrite';
    const isTransparent = mat.shader === 'VRM/UnlitTransparent' || isTransparentZWrite;

    const renderQueueOffsetNumber = this._parseRenderQueue(mat);
    const isCutoff = mat.shader === 'VRM/UnlitCutout';
    const alphaMode = isTransparent ? 'BLEND' : isCutoff ? 'MASK' : 'OPAQUE';
    const alphaCutoff = isCutoff ? (mat.floatProperties?.['_Cutoff'] ?? 0.5) : undefined;

    const tt = this._portTextureTransform(mat);
    const baseColorFactor = (mat.vectorProperties?.['_Color'] ?? [1, 1, 1, 1]).map(gammaEOTF);
    const baseColorTexture = pickTexture(mat, '_MainTex', tt);

    // VRM 0.x unlit gets routed through MToon so VRM-specific knobs
    // (e.g. transparency-with-zwrite) survive. Mirrors three-vrm.
    const mtoon: V1MToonSchema.VRMCMaterialsMToon = {
      specVersion: '1.0',
      transparentWithZWrite: isTransparentZWrite,
      renderQueueOffsetNumber,
      shadeColorFactor: baseColorFactor,
      shadeMultiplyTexture: baseColorTexture,
    };

    return {
      ...def,
      pbrMetallicRoughness: { baseColorFactor, baseColorTexture },
      alphaMode,
      alphaCutoff,
      // eslint-disable-next-line @typescript-eslint/naming-convention
      extensions: { VRMC_materials_mtoon: mtoon },
    };
  }

  private _portTextureTransform(mat: V0Material): { [name: string]: object } {
    const t = mat.vectorProperties?.['_MainTex'];
    if (t == null) return {};

    const offset = [t[0] ?? 0, t[1] ?? 0];
    const scale = [t[2] ?? 1, t[3] ?? 1];
    // V0's offset is bottom-anchored; flip to KHR_texture_transform's
    // top-anchored convention.
    offset[1] = 1.0 - scale[1] - offset[1];

    // eslint-disable-next-line @typescript-eslint/naming-convention
    return { KHR_texture_transform: { offset, scale } };
  }

  private _parseRenderQueue(mat: V0Material): number {
    const isTransparentZWrite = mat.shader === 'VRM/UnlitTransparentZWrite';
    const isTransparent =
      mat.keywordMap?.['_ALPHABLEND_ON'] != null || mat.shader === 'VRM/UnlitTransparent' || isTransparentZWrite;
    const enabledZWrite = mat.floatProperties?.['_ZWrite'] === 1 || isTransparentZWrite;

    if (!isTransparent || mat.renderQueue == null) return 0;
    const map = enabledZWrite ? this._renderQueueMapTransparentZWrite : this._renderQueueMapTransparent;
    return map.get(mat.renderQueue) ?? 0;
  }

  private _populateRenderQueueMap(props: V0Material[]): void {
    const transparent = new Set<number>();
    const transparentZ = new Set<number>();

    for (const m of props) {
      const isTransparentZWrite = m.shader === 'VRM/UnlitTransparentZWrite';
      const isTransparent =
        m.keywordMap?.['_ALPHABLEND_ON'] != null || m.shader === 'VRM/UnlitTransparent' || isTransparentZWrite;
      const enabledZWrite = m.floatProperties?.['_ZWrite'] === 1 || isTransparentZWrite;

      if (!isTransparent || m.renderQueue == null) continue;
      (enabledZWrite ? transparentZ : transparent).add(m.renderQueue);
    }

    if (transparent.size > 10) {
      console.warn(
        `${NAME}: ${transparent.size} transparent render queues — VRM 1.0 supports up to 10. Output may be inaccurate.`,
      );
    }
    if (transparentZ.size > 10) {
      console.warn(`${NAME}: ${transparentZ.size} transparent-z-write render queues — VRM 1.0 supports up to 10.`);
    }

    Array.from(transparent)
      .sort()
      .forEach((q, i) => {
        // [-9, 0]
        const offset = Math.min(Math.max(i - transparent.size + 1, -9), 0);
        this._renderQueueMapTransparent.set(q, offset);
      });
    Array.from(transparentZ)
      .sort()
      .forEach((q, i) => {
        // [0, 9]
        this._renderQueueMapTransparentZWrite.set(q, Math.min(Math.max(i, 0), 9));
      });
  }
}

function pickTexture(
  mat: V0Material,
  key: string,
  tt: { [name: string]: object },
): { index: number; extensions?: object } | undefined {
  const idx = mat.textureProperties?.[key];
  if (idx == null) return undefined;
  return { index: idx, extensions: { ...tt } };
}

function pickTextureWithScale(
  mat: V0Material,
  textureKey: string,
  scaleKey: string,
  tt: { [name: string]: object },
  defaultScale: number,
): { index: number; scale: number; extensions?: object } | undefined {
  const idx = mat.textureProperties?.[textureKey];
  if (idx == null) return undefined;
  return {
    index: idx,
    scale: mat.floatProperties?.[scaleKey] ?? defaultScale,
    extensions: { ...tt },
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
