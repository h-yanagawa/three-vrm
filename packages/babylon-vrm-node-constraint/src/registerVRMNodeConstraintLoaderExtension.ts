import {
  registerGLTFExtension,
  unregisterGLTFExtension,
} from '@babylonjs/loaders/glTF/2.0/glTFLoaderExtensionRegistry';
import { VRMNodeConstraintLoaderExtension } from './VRMNodeConstraintLoaderExtension';

let registered = false;

/**
 * Register the `VRMC_node_constraint` glTF loader extension. Idempotent.
 *
 * Call once before `loadVrmAsync` if you want constraint VRMs to
 * auto-build their manager.
 */
export function registerVRMNodeConstraintLoaderExtension(): void {
  if (registered) return;
  unregisterGLTFExtension('VRMC_node_constraint');
  registerGLTFExtension('VRMC_node_constraint', true, (loader) => new VRMNodeConstraintLoaderExtension(loader));
  registered = true;
}

export function unregisterVRMNodeConstraintLoaderExtension(): void {
  unregisterGLTFExtension('VRMC_node_constraint');
  registered = false;
}
