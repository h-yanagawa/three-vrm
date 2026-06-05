import {
  registerGLTFExtension,
  unregisterGLTFExtension,
} from '@babylonjs/loaders/glTF/2.0/glTFLoaderExtensionRegistry';
import { VRMSpringBoneLoaderExtension } from './VRMSpringBoneLoaderExtension';

let registered = false;

/** Idempotently register the `VRMC_springBone` glTF loader extension. */
export function registerVRMSpringBoneLoaderExtension(): void {
  if (registered) return;
  unregisterGLTFExtension('VRMC_springBone');
  registerGLTFExtension('VRMC_springBone', true, (loader) => new VRMSpringBoneLoaderExtension(loader));
  registered = true;
}

export function unregisterVRMSpringBoneLoaderExtension(): void {
  unregisterGLTFExtension('VRMC_springBone');
  registered = false;
}
