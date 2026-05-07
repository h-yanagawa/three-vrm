import {
  registerGLTFExtension,
  unregisterGLTFExtension,
} from '@babylonjs/loaders/glTF/2.0/glTFLoaderExtensionRegistry';
import { MToonMaterialLoaderExtension } from './MToonMaterialLoaderExtension';

let registered = false;

/**
 * Idempotently register the MToon material loader extension. Babylon's
 * `_loadMaterialAsync` hook will then route any glTF material whose
 * extension list mentions `VRMC_materials_mtoon` through
 * `MToonMaterialLoaderExtension`.
 */
export function registerMToonMaterialLoaderExtension(): void {
  if (registered) return;
  unregisterGLTFExtension('VRMC_materials_mtoon');
  registerGLTFExtension('VRMC_materials_mtoon', true, (loader) => new MToonMaterialLoaderExtension(loader));
  registered = true;
}

export function unregisterMToonMaterialLoaderExtension(): void {
  unregisterGLTFExtension('VRMC_materials_mtoon');
  registered = false;
}
