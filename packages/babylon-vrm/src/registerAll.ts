import { registerVRMCoreLoaderExtension } from '@h-yanagawa/babylon-vrm-core';
import { registerVRMAnimationLoaderExtension } from '@h-yanagawa/babylon-vrm-animation';
import { registerVRMNodeConstraintLoaderExtension } from '@h-yanagawa/babylon-vrm-node-constraint';
import { registerVRMSpringBoneLoaderExtension } from '@h-yanagawa/babylon-vrm-springbone';
import { registerMToonMaterialLoaderExtension } from '@h-yanagawa/babylon-vrm-materials-mtoon';
import { registerVRMMaterialsHDREmissiveMultiplierLoaderExtension } from '@h-yanagawa/babylon-vrm-materials-hdr-emissive-multiplier';
import { registerVRMMaterialsV0CompatLoaderExtension } from '@h-yanagawa/babylon-vrm-materials-v0compat';

let registered = false;

/**
 * Idempotently registers every VRM glTF loader extension this fork
 * ships:
 *
 *  - VRMC_vrm — humanoid, expressions, lookAt, firstPerson, meta
 *  - VRMC_vrm_animation — `.vrma` clip parsing
 *  - VRMC_node_constraint — aim / rotation / roll
 *  - VRMC_springBone (+ extended_collider) — hair / skirt dynamics
 *  - VRMC_materials_mtoon — toon material (PBR fallback in A.0)
 *  - VRMC_materials_hdr_emissiveMultiplier — legacy emissive intensity,
 *    rewritten into KHR_materials_emissive_strength on load
 *  - VRMMaterialsV0CompatLoaderExtension — VRM 0.x → 1.0 material
 *    rewrite (runs *before* the others so they only see V1 input)
 *
 * Call once at app startup, then `loadVrmAsync(scene, …)` from
 * `@h-yanagawa/babylon-vrm-core` to load any VRM file.
 */
export function registerAllVRMLoaderExtensions(): void {
  if (registered) return;
  // V0 compat must be registered first because its `order = -100`
  // makes it run before MToon and friends; the order field is what
  // Babylon's loader sorts on, but registration order also matters
  // when multiple extensions overlap on the same hook.
  registerVRMMaterialsV0CompatLoaderExtension();
  registerVRMMaterialsHDREmissiveMultiplierLoaderExtension();
  registerVRMCoreLoaderExtension();
  registerVRMAnimationLoaderExtension();
  registerVRMNodeConstraintLoaderExtension();
  registerVRMSpringBoneLoaderExtension();
  registerMToonMaterialLoaderExtension();
  registered = true;
}
