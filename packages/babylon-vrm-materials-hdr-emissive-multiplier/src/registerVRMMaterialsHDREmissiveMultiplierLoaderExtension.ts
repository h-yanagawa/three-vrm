import {
  registerGLTFExtension,
  unregisterGLTFExtension,
} from '@babylonjs/loaders/glTF/2.0/glTFLoaderExtensionRegistry';
import { VRMMaterialsHDREmissiveMultiplierLoaderExtension } from './VRMMaterialsHDREmissiveMultiplierLoaderExtension';

let registered = false;

export function registerVRMMaterialsHDREmissiveMultiplierLoaderExtension(): void {
  if (registered) return;
  unregisterGLTFExtension('VRMC_materials_hdr_emissiveMultiplier');
  registerGLTFExtension(
    'VRMC_materials_hdr_emissiveMultiplier',
    true,
    (loader) => new VRMMaterialsHDREmissiveMultiplierLoaderExtension(loader),
  );
  registered = true;
}

export function unregisterVRMMaterialsHDREmissiveMultiplierLoaderExtension(): void {
  unregisterGLTFExtension('VRMC_materials_hdr_emissiveMultiplier');
  registered = false;
}
