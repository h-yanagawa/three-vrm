import {
  registerGLTFExtension,
  unregisterGLTFExtension,
} from '@babylonjs/loaders/glTF/2.0/glTFLoaderExtensionRegistry';
import { VRMAnimationLoaderExtension } from './VRMAnimationLoaderExtension';

let registered = false;

/**
 * Register the `VRMC_vrm_animation` glTF loader extension globally.
 * Idempotent — call once at app startup.
 */
export function registerVRMAnimationLoaderExtension(): void {
  if (registered) return;
  unregisterGLTFExtension('VRMC_vrm_animation');
  registerGLTFExtension('VRMC_vrm_animation', true, (loader) => new VRMAnimationLoaderExtension(loader));
  registered = true;
}

export function unregisterVRMAnimationLoaderExtension(): void {
  unregisterGLTFExtension('VRMC_vrm_animation');
  registered = false;
}
