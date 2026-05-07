import {
  registerGLTFExtension,
  unregisterGLTFExtension,
} from '@babylonjs/loaders/glTF/2.0/glTFLoaderExtensionRegistry';
import { VRMCoreLoaderExtension, type VRMCoreLoaderExtensionOptions } from './VRMCoreLoaderExtension';

let registered = false;
let registeredOptions: VRMCoreLoaderExtensionOptions = {};

/**
 * Register the `VRMC_vrm` glTF loader extension globally with Babylon.
 *
 * Babylon's loader registry is process-global (mirroring the singleton
 * `GLTFLoader.RegisterExtension` model), so calling this once at app
 * startup is sufficient. Subsequent calls update the options that the
 * factory will use for any *future* loader instances.
 *
 * Pass `isGLTFExtension = true` so Babylon only instantiates this for
 * glTFs whose `extensionsUsed` includes `VRMC_vrm` (or `VRM`, which we
 * also key off of internally).
 */
export function registerVRMCoreLoaderExtension(options: VRMCoreLoaderExtensionOptions = {}): void {
  registeredOptions = options;

  if (registered) return;

  unregisterGLTFExtension('VRMC_vrm');
  registerGLTFExtension('VRMC_vrm', true, (loader) => new VRMCoreLoaderExtension(loader, registeredOptions));

  // VRM 0.x avatars use the legacy `VRM` extension key. Also register a
  // factory under that name so the loader instantiates the extension
  // when only the legacy key is present.
  unregisterGLTFExtension('VRM');
  registerGLTFExtension('VRM', true, (loader) => new VRMCoreLoaderExtension(loader, registeredOptions));

  registered = true;
}

export function unregisterVRMCoreLoaderExtension(): void {
  unregisterGLTFExtension('VRMC_vrm');
  unregisterGLTFExtension('VRM');
  registered = false;
}
