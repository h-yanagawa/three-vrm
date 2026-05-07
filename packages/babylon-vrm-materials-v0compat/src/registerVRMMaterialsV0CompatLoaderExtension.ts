import {
  registerGLTFExtension,
  unregisterGLTFExtension,
} from '@babylonjs/loaders/glTF/2.0/glTFLoaderExtensionRegistry';
import { VRMMaterialsV0CompatLoaderExtension } from './VRMMaterialsV0CompatLoaderExtension';

let registered = false;

const KEY = 'VRMMaterialsV0CompatLoaderExtension';

/**
 * Idempotently register the VRM 0.x → 1.0 compat layer. Babylon's
 * extension registry keys are normally glTF extension names, but
 * VRM 0.x doesn't declare an extension to opt into compat — instead
 * the rewrite must run for every VRM 0.x file. We register under our
 * own key with `isGLTFExtension = false` so Babylon instantiates the
 * extension on every load and our `onLoading` hook can early-return
 * for non-VRM-0.x assets.
 */
export function registerVRMMaterialsV0CompatLoaderExtension(): void {
  if (registered) return;
  unregisterGLTFExtension(KEY);
  registerGLTFExtension(KEY, /* isGLTFExtension */ false, (loader) => new VRMMaterialsV0CompatLoaderExtension(loader));
  registered = true;
}

export function unregisterVRMMaterialsV0CompatLoaderExtension(): void {
  unregisterGLTFExtension(KEY);
  registered = false;
}
