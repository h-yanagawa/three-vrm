import { Color3, Material, Mesh, Scene } from '@babylonjs/core';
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
 * Babylon `IGLTFLoaderExtension` for VRMC_materials_mtoon — Phase A.1.
 *
 * Substitutes Babylon's default material with `MToonMaterial` (a
 * custom `ShaderMaterial` subclass) and copies every MToon JSON
 * parameter onto the material. The base PBR slots (`baseColorFactor`,
 * `baseColorTexture`, `emissiveFactor`, `emissiveTexture`,
 * `alphaMode`, `alphaCutoff`, `doubleSided`) are mapped manually
 * from the glTF JSON because `MToonMaterial` doesn't share storage
 * with `PBRMaterial`.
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
    void babylonDrawMode;

    const pending: Promise<unknown>[] = [];

    // ── Base PBR-ish slots from the glTF JSON ───────────────────
    const pbr = material.pbrMetallicRoughness;
    if (pbr != null) {
      if (pbr.baseColorFactor != null) {
        mtoon.color = vec3(pbr.baseColorFactor);
        mtoon.alpha = pbr.baseColorFactor[3] ?? 1;
      }
      if (pbr.baseColorTexture != null) {
        pending.push(
          this._loader
            .loadTextureInfoAsync(`${context}/baseColorTexture`, pbr.baseColorTexture, (tex) => {
              mtoon.map = tex;
            })
            .catch(() => undefined),
        );
      }
    }

    if (material.emissiveFactor != null) mtoon.emissive = vec3(material.emissiveFactor);
    if (material.emissiveTexture != null) {
      pending.push(
        this._loader
          .loadTextureInfoAsync(`${context}/emissiveTexture`, material.emissiveTexture, (tex) => {
            mtoon.emissiveMap = tex;
          })
          .catch(() => undefined),
      );
    }

    // Alpha
    if (material.alphaMode === 'BLEND') {
      mtoon.alphaMode = 2; // ALPHA_COMBINE
    } else if (material.alphaMode === 'MASK') {
      mtoon.alphaCutOff = material.alphaCutoff ?? 0.5;
      mtoon.setAlphaTesting(true);
    }

    if (material.doubleSided === true) mtoon.backFaceCulling = false;

    // ── MToon extension overlay ─────────────────────────────────
    pending.push(...this._applyMToonExtension(context, mtoon, ext));

    return Promise.all(pending).then(() => {
      if (material.index != null) this.materials.set(material.index, mtoon);
      assign(mtoon);
      // Outline pass: clone the primitive mesh we were assigned to,
      // share its Geometry, give it a back-face-culled outline material.
      if (babylonMesh != null) {
        this._maybeAttachOutline(babylonMesh, mtoon);
      }
      return mtoon as Material;
    });
  }

  /**
   * If `mtoon` has an outline width > 0 and a non-`none` width mode,
   * clone the host primitive mesh, parent the clone to the same
   * transform, and assign a "outline" variant of the material that
   * renders back faces first to fake a hand-drawn outline.
   *
   * Mesh.clone with `(name, parent, doNotCloneChildren=true,
   * clonePhysicsImpostor=false)` shares the Geometry by default, so
   * we don't duplicate vertex buffers on the GPU.
   */
  private _maybeAttachOutline(host: AbstractMesh, mtoon: MToonMaterial): void {
    if (mtoon.outlineWidthMode === 'none') return;
    if (!(mtoon.outlineWidthFactor > 0)) return;
    if (!(host instanceof Mesh)) return;

    const outline = host.clone(`${host.name}_outline`, host.parent ?? null, true, false);
    if (outline == null) return;

    const outlineMat = mtoon.clone(`${mtoon.name}_outline`) as MToonMaterial | null;
    if (outlineMat == null) return;
    outlineMat.isOutline = true;
    // Render only the back faces of the outline-clone mesh — that's
    // what produces the silhouette ring. Babylon's
    // `sideOrientation = ClockWiseSideOrientation` flips the winding
    // for this material, so what GL treats as "front face" maps to
    // the cloned mesh's *back* triangles. We then enable
    // backFaceCulling so the (now) front-facing pass culls and only
    // the desired back-pass survives. Leaving culling off here
    // renders both passes and the dark outline color floods the
    // entire silhouette (visually identical to the body).
    outlineMat.sideOrientation = Material.ClockWiseSideOrientation;
    outlineMat.backFaceCulling = true;
    outline.material = outlineMat;
    outline.skeleton = host.skeleton;
    outline.morphTargetManager = host.morphTargetManager;
  }

  // ───────────────────────────── helpers ────────────────────────────

  private _applyMToonExtension(
    context: string,
    m: MToonMaterial,
    ext: VRMCMToonSchema.VRMCMaterialsMToon,
  ): Promise<unknown>[] {
    const pending: Promise<unknown>[] = [];

    if (ext.transparentWithZWrite != null) m.transparentWithZWrite = ext.transparentWithZWrite;
    if (ext.transparentWithZWrite === true) m.forceDepthWrite = true;

    if (ext.shadeColorFactor != null) m.shadeColorFactor = vec3(ext.shadeColorFactor);
    if (ext.shadeMultiplyTexture != null) {
      pending.push(this._loadTextureInto(context, ext.shadeMultiplyTexture, (t) => (m.shadeMultiplyTexture = t)));
    }

    if (ext.shadingShiftFactor != null) m.shadingShiftFactor = ext.shadingShiftFactor;
    if (ext.shadingShiftTexture != null) {
      pending.push(this._loadTextureInto(context, ext.shadingShiftTexture, (t) => (m.shadingShiftTexture = t)));
      if (ext.shadingShiftTexture.scale != null) m.shadingShiftTextureScale = ext.shadingShiftTexture.scale;
    }
    if (ext.shadingToonyFactor != null) m.shadingToonyFactor = ext.shadingToonyFactor;
    if (ext.giEqualizationFactor != null) m.giEqualizationFactor = ext.giEqualizationFactor;

    if (ext.matcapFactor != null) m.matcapFactor = vec3(ext.matcapFactor);
    if (ext.matcapTexture != null) {
      pending.push(this._loadTextureInto(context, ext.matcapTexture, (t) => (m.matcapTexture = t)));
    }

    if (ext.parametricRimColorFactor != null) m.parametricRimColorFactor = vec3(ext.parametricRimColorFactor);
    if (ext.rimMultiplyTexture != null) {
      pending.push(this._loadTextureInto(context, ext.rimMultiplyTexture, (t) => (m.rimMultiplyTexture = t)));
    }
    if (ext.rimLightingMixFactor != null) m.rimLightingMixFactor = ext.rimLightingMixFactor;
    if (ext.parametricRimFresnelPowerFactor != null) {
      m.parametricRimFresnelPowerFactor = ext.parametricRimFresnelPowerFactor;
    }
    if (ext.parametricRimLiftFactor != null) m.parametricRimLiftFactor = ext.parametricRimLiftFactor;

    if (ext.outlineWidthMode != null) m.outlineWidthMode = ext.outlineWidthMode as MToonMaterialOutlineWidthMode;
    if (ext.outlineWidthFactor != null) m.outlineWidthFactor = ext.outlineWidthFactor;
    if (ext.outlineWidthMultiplyTexture != null) {
      pending.push(
        this._loadTextureInto(context, ext.outlineWidthMultiplyTexture, (t) => (m.outlineWidthMultiplyTexture = t)),
      );
    }
    if (ext.outlineColorFactor != null) m.outlineColorFactor = vec3(ext.outlineColorFactor);
    if (ext.outlineLightingMixFactor != null) m.outlineLightingMixFactor = ext.outlineLightingMixFactor;

    if (ext.uvAnimationMaskTexture != null) {
      pending.push(this._loadTextureInto(context, ext.uvAnimationMaskTexture, (t) => (m.uvAnimationMaskTexture = t)));
    }
    if (ext.uvAnimationScrollXSpeedFactor != null) m.uvAnimationScrollXSpeedFactor = ext.uvAnimationScrollXSpeedFactor;
    if (ext.uvAnimationScrollYSpeedFactor != null) m.uvAnimationScrollYSpeedFactor = ext.uvAnimationScrollYSpeedFactor;
    if (ext.uvAnimationRotationSpeedFactor != null) {
      m.uvAnimationRotationSpeedFactor = ext.uvAnimationRotationSpeedFactor;
    }

    const debug = (ext as { debugMode?: string }).debugMode;
    if (debug != null) m.mtoonDebugMode = debug as MToonMaterialDebugMode;

    return pending;
  }

  /**
   * Load a texture-info-shaped object via the loader's standard
   * texture pipeline and stash the resulting BaseTexture into the
   * material slot.
   */
  private _loadTextureInto(
    context: string,
    info: { index?: number },
    assign: (tex: BaseTexture) => void,
  ): Promise<unknown> {
    if (info.index == null) return Promise.resolve();
    return this._loader
      .loadTextureInfoAsync(`${context}/textures/${info.index}`, info as ITextureInfo, (tex) => assign(tex))
      .catch(() => undefined);
  }
}

function vec3(arr: number[]): Color3 {
  return new Color3(arr[0] ?? 0, arr[1] ?? 0, arr[2] ?? 0);
}

export type { ITextureInfo };
