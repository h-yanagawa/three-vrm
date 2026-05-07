# Babylon.js Port Walkthrough

This fork is being migrated from Three.js to Babylon.js. The plan is to
introduce `babylon-vrm-*` packages alongside the existing `three-vrm-*`
ones, and once each Babylon package reaches feature parity, retire the
Three counterpart. The eight engine-agnostic `@pixiv/types-*` schema
packages stay shared.

Target scope: `@h-yanagawa/` (placeholder). License: MIT (inherited).

## Milestone Map

| ID | Scope | Status |
|----|------|--------|
| M0 | Scaffold + abstractions + sanity tests | ✅ done |
| M1 | `babylon-vrm-core` — loader plugin, humanoid, meta | ✅ done |
| M2 | Expressions / LookAt / FirstPerson | ✅ done |
| M3 | `babylon-vrm-animation` | pending |
| M4 | `babylon-vrm-node-constraint` | pending |
| M5 | `babylon-vrm-springbone` | pending |
| M6 | `babylon-vrm-materials-mtoon` Phase A (ShaderMaterial) | pending |
| M7 | `babylon-vrm-materials-v0compat` | pending |
| M8 | `babylon-vrm` umbrella + integration | pending |
| M9 | Remove `three-vrm-*` packages | pending |
| M10 | MToon Phase B (NodeMaterial / WebGPU) | pending |

## M0 — What Landed

### `packages/babylon-vrm-core/`

A new workspace package, structured to mirror `packages/three-vrm-core/`
so that subsequent porting is mechanical:

- **`package.json`** — `@h-yanagawa/babylon-vrm-core@0.0.0`. Depends on
  the existing `@pixiv/types-vrm-*` schema packages. `@babylonjs/core`
  and `@babylonjs/loaders` are peer dependencies (`^8 || ^9`).
- **`src/types/IVrmNode.ts`** — engine-thin node abstraction. Pure-math
  layers (spring bones, constraints, lookAt) consume this interface
  rather than `BABYLON.TransformNode` directly, so they can be unit
  tested against fakes and stay unaware of Babylon specifics.
- **`src/types/BabylonNodeAdapter.ts`** — wraps a Babylon
  `TransformNode` as an `IVrmNode`. Used at the boundary where the
  glTF loader hands us scene-graph nodes.
- **`src/utils/setFromUnitVectorsToRef.ts`** — reimplements
  `THREE.Quaternion.setFromUnitVectors`, which Babylon does not ship.
  Spring bones, aim constraints, and roll constraints all rely on it,
  so it lives in core.
- **`src/tests/createTestScene.ts`** — `NullEngine + Scene` harness
  with a dummy `FreeCamera` (Babylon's render path requires an active
  camera even in headless mode).
- **`src/tests/matchers/`** — `toBeCloseToVector3` / `toBeCloseToQuaternion`
  Vitest matchers retargeted at Babylon types.

### Repo-wide changes

- **Root `package.json`** — added `@babylonjs/core` and
  `@babylonjs/loaders` to `devDependencies`. They live at the root
  rather than per-package because Vitest resolves them once across
  the workspace.
- **`bin/build.mjs`** — added `@babylonjs/core` and `@babylonjs/loaders`
  to the esbuild `external` list. Without this, Babylon would be
  inlined into the bundle (≈5.9 MB instead of ≈1 KB).

### Verified Plan Assumptions

- **Babylon `Bone` ↔ `TransformNode` sync direction.** The plan assumes
  we can drive humanoid bones by mutating their linked TransformNodes;
  this requires the sync to be `Bone ← TransformNode`. Confirmed both
  by reading `@babylonjs/core/Bones/skeleton.ts` (the `prepare()` loop
  copies `node.position/rotationQuaternion/scaling` into the bone) and
  by the live test in `src/tests/boneTransformSync.test.ts`. The trigger
  point in headless tests is `Skeleton.prepare(true)`; in normal
  rendering it is the per-frame mesh draw.

### Test & Build Status

```
pnpm test       # 14 files, 102 tests passing (no regressions)
pnpm build      # babylon-vrm-core ESM 1.1 KB / CJS 1.5 KB
```

## M1 — What Landed

Core VRM load path. A `.vrm` file can now be loaded into a Babylon
scene and wrapped in a typed handle exposing humanoid bones and
metadata.

### Type-only modules (no runtime change)

- `src/humanoid/VRMHumanBoneName.ts` / `VRMRequiredHumanBoneName.ts` /
  `VRMHumanBoneList.ts` / `VRMHumanBoneParentMap.ts` — bone-name
  enumerations, identical to three-vrm.
- `src/humanoid/VRMHumanBone.ts` — defines a bone as `{ node: TransformNode }`.
- `src/humanoid/VRMHumanBones.ts`, `VRMPose.ts`, `VRMPoseTransform.ts`
- `src/meta/VRM0Meta.ts` / `VRM1Meta.ts` / `VRMMeta.ts` — meta shapes.
  `VRM0Meta.texture` is typed as `BaseTexture` (Babylon counterpart of
  `THREE.Texture`).

### Humanoid runtime

- `src/humanoid/VRMRig.ts` — bone-state container. Captures rest pose
  on construction, supports `getPose` / `setPose` / `resetPose`.
- `src/humanoid/VRMHumanoidRig.ts` — builds a parallel normalized
  TransformNode tree. Each normalized bone's local position is set to
  its world-space offset from the nearest humanoid ancestor in the raw
  rig, decoupling normalized rotation from parent rotation. The
  `update()` method propagates normalized rotations back into the raw
  rig using the formula
  `raw.q = invParentWorld * rig.q * parentWorld * boneRest`.
- `src/humanoid/VRMHumanoid.ts` — façade exposing both rigs through
  `getRawBoneNode` / `getNormalizedBoneNode` / `setRawPose` / etc.

### glTF loader extension

- `src/loader/VRMCoreLoaderExtension.ts` — Babylon
  `IGLTFLoaderExtension` for `VRMC_vrm` and the legacy `VRM` (0.x)
  extension key. Captures the parsed extension JSON in `onLoading()`,
  resolves humanoid bone indices to their `_babylonTransformNode`
  links in `onReady()`, and stores the result on its own
  `runtime: VRMRuntime` field.
- `src/loader/registerVRMCoreLoaderExtension.ts` — idempotent global
  registration via `registerGLTFExtension`. Babylon's loader registry
  is process-global so this runs once per app.

### Top-level API

- `src/loadVrmAsync.ts` — `loadVrmAsync(scene, source, options)`.
  Mechanics:
  1. Lazily registers the VRM extension.
  2. Subscribes once to `SceneLoader.OnPluginActivatedObservable` to
     capture the activated `GLTFFileLoader`, then via its
     `onExtensionLoadedObservable` to capture the
     `VRMCoreLoaderExtension` instance for this load.
  3. Calls `LoadAssetContainerAsync`, awaits.
  4. Reads `runtime` off the captured extension and wraps everything
     in a `BabylonVRM`.
- `src/BabylonVRM.ts` — user-facing handle. Holds `scene`, `container`,
  `rootNode`, `meta`, `humanoid`, exposes `update(delta)` and
  `dispose()`. Future milestones extend it with `expressionManager`,
  `lookAt`, `firstPerson`, etc.

### Test & demo

- `src/tests/loadVrmAsync.integration.test.ts` — loads
  `packages/three-vrm-animation/examples/models/VRM1_Constraint_Twist_Sample.vrm`
  via `NullEngine` and asserts that `meta.metaVersion === '1'` and
  the humanoid resolves both raw and normalized bone nodes.
- `examples/basic.html` — minimal browser demo: load a VRM with
  default PBR materials and an interactive camera.
- `examples/babylon-side.html` and `examples/three-side.html` — paired
  demos that render the same VRM with the same humanoid sin-driven
  motion in each engine.
- `examples/compare.html` — side-by-side iframe wrapper around the two
  paired demos. Useful to eyeball that both stacks reach the same
  humanoid pose.
- `examples/babylon-shim.js` and `examples/babylon-loaders-shim.js` —
  tiny ESM modules that re-export Babylon's UMD globals. The HTML
  demos load Babylon via `<script src=…cdn.babylonjs.com…>`, then the
  import map maps `@babylonjs/core` and the relevant deep paths to
  these shims. ESM-via-esm.sh proved unreliable because the glTF
  loader plugin registration ran on a different module identity from
  the runtime, breaking `.glb` scene loading.

To browse the demos locally, serve the repo root (e.g.
`python3 -m http.server 8765`) and open
`http://localhost:8765/packages/babylon-vrm-core/examples/compare.html`.

### Status

```
pnpm test          # 15 files, 103 tests (102 + 1 integration) passing
pnpm build         # babylon-vrm-core ESM 16.2 KB / CJS 16.9 KB
```

### Visual verification

Confirmed by opening `examples/compare.html` in a browser. The same
VRM (`VRM1_Constraint_Twist_Sample.vrm`) loads in both engines and
renders at the same camera framing; per-frame humanoid pose updates
(`head.y = lua.z = rua.x = ¼π·sin(πt)` applied through the normalized
rig) reach equivalent poses on both sides. Quality differs because
Babylon currently uses default PBR materials while three-vrm renders
MToon — that gap closes in M6.

Lessons learned during the demo work:

- esm.sh-served Babylon ESM proved unreliable: the glTF loader plugin
  registration ran on a different module identity from the runtime,
  so `.glb` scenes fail with "Unsupported version: 2.0" or JSON-parse
  errors. The fix is to load Babylon as UMD via
  `cdn.babylonjs.com` and route ESM imports through tiny shim modules
  that re-export `window.BABYLON`.
- Babylon `ArcRotateCamera` defaults (`fov ≈ 0.8 rad`,
  `beta = π/2.4`) don't match three.js `PerspectiveCamera` defaults.
  For visual parity set `fov = 30° vertical`, `fovMode = 0`,
  `alpha = π/2`, `beta = π/2`, `radius = 3`.

## M2 — What Landed

Three features, ported in parallel based on three Explore-agent specs
(see Phase 1 of the multi-agent plan in M2-A/C/E):

### Expressions (`src/expressions/`)

- `VRMExpression`, `VRMExpressionManager` — engine-agnostic registry
  with the override-multiplier algorithm (blink/lookAt/mouth) lifted
  from three-vrm.
- `VRMExpressionMorphTargetBind` — fans out a single glTF morph index
  across every `AbstractMesh` returned by
  `INode._primitiveBabylonMeshes`, so multi-primitive meshes still
  blend correctly (plan Risk #2).
- `VRMExpressionMaterialColorBind` — covers PBRMaterial `albedoColor`/
  `emissiveColor`/`alpha` and StandardMaterial `diffuseColor`/
  `emissiveColor`/`alpha`. MToon-only color slots (`shadeColor`,
  `outlineColor`, etc.) silently no-op for now and will start writing
  once M6 lands a Babylon MToonMaterial.
- `VRMExpressionTextureTransformBind` — clones each animated texture
  before mutating `uOffset/vOffset/uScale/vScale` so other materials
  sharing the texture aren't disturbed.

### FirstPerson (`src/firstPerson/`)

- `VRMFirstPerson` exposes the `'firstPersonOnly' | 'thirdPersonOnly'
  | 'auto' | 'both'` annotations. Camera visibility is implemented via
  `AbstractMesh.layerMask` (the analogue of three.js' Object3D.layers
  bitmask).
- `auto` mode walks each candidate mesh's vertex skin indices/weights
  to detect any influence from the head bone or its descendants. If
  found, the mesh becomes third-person-only as a whole. Note: this is
  the safe approximation; three-vrm's per-triangle headless rebuild
  is deferred until a use-case forces it.
- Babylon `VertexBuffer.MatricesIndicesKind` etc. aren't exposed on
  the UMD bundle, so the implementation uses the underlying string
  literals (`"matricesIndices"`, `"matricesWeights"`) directly.

### LookAt (`src/lookAt/`)

- `VRMLookAtRangeMap`, `VRMLookAtBoneApplier`,
  `VRMLookAtExpressionApplier`, `VRMLookAt` mirror three-vrm
  one-to-one. Pure quaternion math — the only Babylon-specific bit
  is the YXZ Euler order, which `Quaternion.RotationYawPitchRoll`
  already provides.
- Bone applier writes to the **normalized** rig so
  `VRMHumanoidRig.update()` propagates eye rotations through to the
  raw bones — same trick as the M1 humanoid update.
- Avoids `BABYLON.TmpVectors` (also missing on the UMD shim) by
  keeping a module-local scratch `Vector3`.

### Loader plumbing

`VRMCoreLoaderExtension` now also builds an `expressionManager`,
`firstPerson` and `lookAt` during `onReady()`. `VRMRuntime` and
`BabylonVRM` were extended to surface them. `BabylonVRM.update(delta)`
now ticks humanoid → lookAt → expression in that order.

### Test & demo

- Three new integration tests in
  `src/tests/loadVrmAsync.integration.test.ts` confirm that loading
  the fixture VRM produces a populated expression manager with the
  `happy` preset, a non-empty firstPerson annotation set, and a
  lookAt that runs without throwing.
- `examples/babylon-side.html` and `examples/three-side.html` were
  extended with an orbiting lookAt target and a slow-sin "happy"
  expression sweep so `compare.html` shows both engines reaching the
  same closed-eye smile.

### Status

```
pnpm test          # 15 files, 106 tests (3 new) passing
pnpm build         # babylon-vrm-core ESM ~26 KB / CJS ~27 KB
```

### Lessons learned

- Babylon's `TmpVectors` and `VertexBuffer` are not exported on the
  UMD bundle served by `cdn.babylonjs.com`. Anything in
  `babylon-vrm-core` that imports them transparently breaks the
  browser demos. Default to: do not depend on Babylon class statics or
  internal scratch helpers — write our own.
- The Babylon UMD shim approach (introduced in M1) keeps holding up
  for the demos, but each new Babylon symbol used in `babylon-vrm-core`
  must also be added to `examples/babylon-shim.js`. We avoid this
  whenever possible by writing portable code instead.

## How to Continue

Pick up at M3 — `babylon-vrm-animation` (the `.vrma` clip loader).
The work splits into:

1. Port `VRMAnimationLoaderPlugin` as a Babylon `IGLTFLoaderExtension`
   keyed on `VRMC_vrm_animation`.
2. Translate parsed humanoid + expression channels into a Babylon
   `AnimationGroup` whose `targetedAnimations` write to the linked
   `TransformNode.rotationQuaternion` / `position` and the
   expression-weight holder objects.
3. Implement `VrmLookAtQuaternionProxy` as a tiny class with a
   `rotationQuaternion` setter that decomposes (YXZ) into yaw/pitch
   and forwards to `vrm.lookAt`.
4. Add a `retarget(otherVrm)` helper to clone the AnimationGroup with
   targets resolved against a different VRM's humanoid.
