import type { AbstractMesh } from '@babylonjs/core';
import type { VRMFirstPersonMeshAnnotationType } from './VRMFirstPersonMeshAnnotationType';

/**
 * One mesh's visibility annotation. `meshes` may include multiple
 * primitives because a single glTF mesh with multiple primitives loads
 * as multiple Babylon AbstractMesh instances.
 */
export interface VRMFirstPersonMeshAnnotation {
  meshes: AbstractMesh[];
  type: VRMFirstPersonMeshAnnotationType;
}
