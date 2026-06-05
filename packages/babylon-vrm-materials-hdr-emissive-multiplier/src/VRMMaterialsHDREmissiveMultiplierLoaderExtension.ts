import type { IDisposable } from '@babylonjs/core';
import type { IGLTFLoaderExtension } from '@babylonjs/loaders/glTF/glTFFileLoader';
import type { GLTFLoader } from '@babylonjs/loaders/glTF/2.0/glTFLoader';
import type * as HDRSchema from '@pixiv/types-vrmc-materials-hdr-emissive-multiplier-1.0';

const NAME = 'VRMC_materials_hdr_emissiveMultiplier';

/**
 * Lowers VRMC_materials_hdr_emissiveMultiplier into the modern
 * `KHR_materials_emissive_strength` extension at JSON-rewrite time.
 *
 * three-vrm's plugin patches `materialParams.emissiveIntensity` in
 * `extendMaterialParams`. Babylon's glTF loader doesn't expose that
 * exact hook, but `KHR_materials_emissive_strength` is already
 * supported by `@babylonjs/loaders`, so the cleanest port is to
 * rewrite the JSON in `onLoading` and let the standard loader do the
 * rest.
 *
 * The extension is archived in the VRM spec; we still emit the
 * deprecation warning for parity with three-vrm.
 */
export class VRMMaterialsHDREmissiveMultiplierLoaderExtension implements IGLTFLoaderExtension, IDisposable {
  public readonly name: string = NAME;
  public enabled: boolean = true;

  private _loader: GLTFLoader;
  private _warned = false;

  public constructor(loader: GLTFLoader) {
    this._loader = loader;
  }

  public dispose(): void {}

  public onLoading(): void {
    const materials = this._loader.gltf.materials;
    if (materials == null) return;

    for (const mat of materials) {
      const ext = mat?.extensions?.[NAME] as HDRSchema.VRMCMaterialsHDREmissiveMultiplier | undefined;
      if (ext == null) continue;

      if (!this._warned) {
        console.warn(`${NAME}: this extension is archived; prefer KHR_materials_emissive_strength on new exports.`);
        this._warned = true;
      }

      // Rewrite into KHR_materials_emissive_strength — semantically
      // equivalent and natively supported by Babylon's glTF loader.
      mat.extensions = mat.extensions ?? {};
      mat.extensions['KHR_materials_emissive_strength'] = mat.extensions['KHR_materials_emissive_strength'] ?? {
        emissiveStrength: ext.emissiveMultiplier,
      };
    }

    // Make sure the lowered extension appears in extensionsUsed so
    // Babylon's loader picks it up.
    const used = (this._loader.gltf.extensionsUsed = this._loader.gltf.extensionsUsed ?? []);
    if (used.indexOf('KHR_materials_emissive_strength') === -1) {
      used.push('KHR_materials_emissive_strength');
    }
  }
}
