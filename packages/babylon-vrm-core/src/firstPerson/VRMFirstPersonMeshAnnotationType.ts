/**
 * Per-mesh visibility hint defined by VRMC_vrm.firstPerson:
 *  - `firstPersonOnly`: visible only to the first-person camera.
 *  - `thirdPersonOnly`: visible only to the third-person camera.
 *  - `auto`: generate a "headless" copy of the mesh with the head's
 *    skinning influence dropped, and assign visibility per-half.
 *  - `both`: visible to both cameras (no layer changes).
 */
export type VRMFirstPersonMeshAnnotationType = 'firstPersonOnly' | 'thirdPersonOnly' | 'auto' | 'both';
