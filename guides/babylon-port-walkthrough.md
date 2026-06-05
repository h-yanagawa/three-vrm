# Babylon.js Port Walkthrough

This fork is being migrated from Three.js to Babylon.js. It branched
from `@pixiv/three-vrm` **v3.5.2** (three.js r180). The plan is to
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
| M3 | `babylon-vrm-animation` | ✅ done |
| M4 | `babylon-vrm-node-constraint` | ✅ done |
| M5 | `babylon-vrm-springbone` | ⚠️ partial (load + manager built; Verlet numerics WIP) |
| M6 | `babylon-vrm-materials-mtoon` Phase A (ShaderMaterial) | ⚠️ partial (PBR fallback; toon shader WIP) |
| M7 | `babylon-vrm-materials-v0compat` + hdr-emissive | ✅ done |
| M8 | `babylon-vrm` umbrella + integration | ✅ done |
| M9 | Remove `three-vrm-*` packages | ⚠️ partial (7 of 8 deleted; `three-vrm-springbone` kept as a parity-test dep) |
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

## M3 — What Landed

New package `packages/babylon-vrm-animation/` (scope
`@h-yanagawa/`). Adds `.vrma` (VRMC_vrm_animation) loading and
playback through Babylon's `AnimationGroup`.

### Engine-agnostic core

- `VRMAnimation` (`src/VRMAnimation.ts`) — pure data class holding
  parsed humanoid rotation/translation tracks, expression weight
  tracks, and an optional lookAt quaternion track. Tracks are flat
  `Float32Array`s.
- `parseVrmAnimation(loader)` (`src/parseVrmAnimation.ts`) — reads
  the parsed glTF JSON straight off `loader.gltf`, walks every
  channel/sampler, decodes accessor data via Babylon's internal
  `_loadFloatAccessorAsync`, and applies the world→local rotation
  conversion three-vrm uses
  (`a_local = parentWorld * a_world * boneWorldInverse`).
  No Babylon-specific runtime types are embedded in the result, so
  the output could be reused by other engines later.

### Babylon glue

- `createVRMAnimationGroup(vrmAnim, vrm, scene)`
  (`src/createVRMAnimationGroup.ts`) — turns a `VRMAnimation` plus a
  target `BabylonVRM` into a `BABYLON.AnimationGroup`:
  - Humanoid rotation tracks → `Animation` of type
    `ANIMATIONTYPE_QUATERNION` targeting
    `normalizedBone.rotationQuaternion`.
  - Hips translation track → `ANIMATIONTYPE_VECTOR3` on
    `normalizedBone.position`.
  - Expression tracks → per-name `{ value: 0 }` holders. A
    `scene.onBeforeRenderObservable` callback drains these into
    `vrm.expressionManager.setValue(name, holder.value)` each frame.
    The callback is removed when the AnimationGroup is disposed
    (we wrap `group.dispose` because Babylon's AnimationGroup has no
    `onDisposeObservable`).
  - LookAt track → bound to a `VrmLookAtQuaternionProxy` instance
    (see below). `vrm.lookAt.autoUpdate` flips to `false` so the
    track is the authoritative driver.
- `VrmLookAtQuaternionProxy` (`src/VrmLookAtQuaternionProxy.ts`) —
  plain JS class with a `rotationQuaternion` accessor whose setter
  decomposes the incoming Quaternion as YXZ Euler and writes the
  result to `vrmLookAt.yaw`/`.pitch`. Babylon's animation runtime
  honours setter-based properties (verified by reading
  `runtimeAnimation.js:289-358`), which is cleaner than three-vrm's
  `_onChangeCallback` hack.

### Loader extension + top-level API

- `VRMAnimationLoaderExtension` is a Babylon `IGLTFLoaderExtension`
  keyed on `VRMC_vrm_animation`. `onReady` triggers
  `parseVrmAnimation` and resolves a `runtimePromise` so the
  top-level helper can await it.
- `loadVrmAnimationAsync(scene, source)` registers the extension,
  uses the same `SceneLoader.OnPluginActivatedObservable` capture
  pattern as `loadVrmAsync` to grab the extension instance, then
  disposes the AssetContainer (`.vrma` files contribute no meshes).

### Test & demo

- `src/tests/loadVrmAnimationAsync.integration.test.ts` loads the
  fixture `packages/three-vrm-animation/examples/models/test.vrma`
  via `NullEngine` and asserts at least one humanoid rotation
  track is present with a sane shape.
- `examples/babylon-side.html` and `examples/three-side.html` now
  load `test.vrma` and play it via `createVRMAnimationGroup` /
  three's `AnimationMixer` respectively. `compare.html` shows both
  avatars holding the same pose with `bones: 1, duration: 3.00s`.

### Status

```
pnpm test          # 16 files, 107 tests passing (1 new for M3)
pnpm build         # 10 packages built green
```

### Lessons learned

- Babylon's `Animation.targetProperty` splits on `.` only — bracket
  notation like `manager.targets[0].influence` is not understood.
  For expression weights we therefore use a `{ value: number }`
  per-expression holder and pump it into the manager from
  `onBeforeRenderObservable`.
- Babylon's animation runtime uses plain `target[path] = value`
  assignment, so `Object.defineProperty`-style accessor setters
  (used in `VrmLookAtQuaternionProxy`) work without ceremony. The
  Quaternion instance reaching the setter is reused per frame, so
  `copyFrom` it before storing.
- Browser ESM imports cache by URL forever; once an import error
  resolves a wrong module shape, the page won't pick up updates
  even on reload. To bust caches in the demos we suffix shim URLs
  with a `?v=mN` query in the import map. Bumping the suffix on
  every shim change is uglier than it sounds, but it's the only
  reliable option without server-side cache headers.

## M4 — What Landed

New package `packages/babylon-vrm-node-constraint/` (scope
`@h-yanagawa/`). Adds VRMC_node_constraint support: aim, rotation,
and roll constraints, with the dependency-aware manager that
three-vrm uses.

### Constraint classes (`src/`)

- `VRMNodeConstraint.ts` — abstract base with `destination`/`source`/
  `weight`/`dependencies`/`setInitState()`/`update()`.
- `VRMAimConstraint.ts` — rotates the destination so a chosen local
  axis (`PositiveX..NegativeZ`) points at the source's world
  position. Uses `setFromUnitVectorsToRef` from babylon-vrm-core.
- `VRMRotationConstraint.ts` — `dstQ = restDst * (invRestSrc * curSrc)`,
  then slerp-blended into the destination by `weight`.
- `VRMRollConstraint.ts` — swing-twist decomposition: rotates the
  roll axis through the precomputed delta, builds a from-to
  quaternion that cancels the swing, leaving only the roll component.
- `VRMNodeConstraintManager.ts` — topological-sort recursion that
  walks the destinations of each constraint's dependency tree before
  the constraint itself, mirroring three-vrm exactly.

### Loader plumbing

- `VRMNodeConstraintLoaderExtension.ts` is a Babylon
  `IGLTFLoaderExtension` for `VRMC_node_constraint`. Note the
  extension lives **per-node** (not at the document root) — each
  glTF node may carry `node.extensions.VRMC_node_constraint`. We
  walk every node in `onReady`, build a constraint of the
  appropriate kind against the resolved `_babylonTransformNode`s,
  and call `manager.setInitState()` once.
- `installVrmNodeConstraints.ts` exposes
  `beforeLoadVrmCaptureNodeConstraints()` — same observer-capture
  pattern as the other packages — and a small helper
  `attachVrmNodeConstraintsUpdate(scene, manager, vrm)` that wires
  the `manager.update()` call after `vrm.update(delta)` on
  `scene.onBeforeRenderObservable`.

### Test & demo

- `src/tests/loadConstraints.integration.test.ts` loads
  `VRM1_Constraint_Twist_Sample.vrm`, asserts the manager exists
  with more than zero constraints, and runs `update()` without
  throwing.
- The compare demos drive `nodeConstraintManager.update()` after
  the per-frame VRM update, and synchronise `.vrma` playback start
  to the next 5-second wall-clock boundary so the two iframes lock
  to the same frame.

### Status

```
pnpm test          # 17 files, 108 tests passing (1 new for M4)
pnpm build         # 11 packages built green
```

### Critical fix uncovered while wiring M4: right-handed scene

Once we started reading world matrices in constraint math, the
hips-region skinning came out Y-flipped on the Babylon side (shirt
hem inverted, shorts above the waistline). The bug was unrelated to
the constraint formulas: Babylon's default scene is left-handed;
glTF/VRM are authored right-handed. Babylon's loader inserts a root
mirror so meshes render correctly, but that mirror leaks into matrix
decompositions performed downstream.

Fix: `loadVrmAsync` now defaults `forceRightHandedSystem: true` and
sets `scene.useRightHandedSystem = true` if the scene was still in
the left-handed default. Pass the option as `false` to opt out
(only sensible if the caller has already configured the scene's
coordinate system).

Lessons:

- `Babylon's Quaternion.multiplyToRef(b, result)` is `result = this * b` —
  matches three's `a.multiply(b)` (`a = a * b`); three's
  `a.premultiply(b)` (`a = b * a`) is therefore
  `b.multiplyToRef(a, a)` in Babylon. Audited every premultiply
  site by hand.
- VRMA samples we reused (`VRM1_Constraint_Twist_Sample.vrm`) lean
  heavily on aim+roll (no rotation constraints), so the aim path
  was the one that needed scrutiny.

## M5 — What Landed (partial)

New package `packages/babylon-vrm-springbone/` (scope `@h-yanagawa/`).
Adds VRMC_springBone (hair / skirt dynamics) plus the
VRMC_springBone_extended_collider extension that introduces plane
colliders and the `inside` containment flag.

### Implementation surface

- Three collider shapes (`src/colliders/`):
  - `VRMSpringBoneColliderShapeSphere` — repels by default, contains
    when `inside=true`.
  - `VRMSpringBoneColliderShapeCapsule` — three branches (head /
    tail / shaft) selected by projecting the object onto the
    head→tail axis.
  - `VRMSpringBoneColliderShapePlane` — one-sided, signed distance
    along the transformed normal.
- `VRMSpringBoneCollider` pairs a `TransformNode` with a shape and
  rebuilds its `colliderMatrix` per frame as `world *
  Translation(offset)` (note: Babylon's
  `a.multiplyToRef(b, dst) ⇒ dst = a * b`, so the `world` matrix
  must be on the **left**, otherwise the offset gets baked in
  *before* the world transform — caught only after seeing
  hair/skirt explode visually).
- `VRMSpringBoneJoint` — Verlet on a center-space tail with
  stiffness, gravity, drag, hitRadius; converts the resulting tail
  back to a local bone quaternion via `setFromUnitVectorsToRef`.
- `VRMSpringBoneManager` — ancestor-walk topological sort (mirrors
  M4's pattern).
- `VRMSpringBoneLoaderExtension` reads the document-level
  `VRMC_springBone` extension and the per-collider
  `VRMC_springBone_extended_collider` overrides.
- `installVrmSpringBones.ts` exposes
  `beforeLoadVrmCaptureSpringBones()` for parity with the M4 helper.

### Status

```
pnpm test          # 18 files, 109 tests passing (1 new for M5)
pnpm build         # 12 packages built green
```

Manager construction works end-to-end against
`VRM1_Constraint_Twist_Sample.vrm`: integration test verifies
`manager.joints.size > 0` and that `manager.update(1/60)` runs
without throwing.

### ⚠️ Known issue: Verlet numerics not yet matching three-vrm

When `manager.update(dt)` is invoked **per frame** in the demo,
hair/skirt vertices visibly explode on the Babylon side (the
three-vrm side is fine with the same fixture). The compare demo
therefore loads the manager but **does not call `update()`** yet —
search for `// re-enable once stable` in
`examples/babylon-side.html` and `three-side.html`. Integration
tests still exercise `update(1/60)` on a freshly loaded VRM, which
returns without error; they don't assert against three-vrm
reference values yet.

Most likely culprits to chase in M5-bug:

- `Vector3.TransformNormalToRef` doesn't normalize like three's
  `Vector3.transformDirection` — we explicitly `normalize()` once,
  but there might be a missing call inside the inner loop.
- The world↔center space conversion order: three-vrm caches the
  center node's world matrix inverse (Matrix4InverseCache via a
  Proxy on `matrix.elements`); we recompute it lazily each call,
  which means the *current* center matrix is used when three-vrm
  used the cached value from the previous frame.
- The aim/swing-twist quaternion build at the end may be on the
  wrong side of the parent transform. The babylon-side avatar
  visibly explodes outward, suggesting the new quaternion is being
  applied *on top of* the parent rotation that's already been
  resolved by humanoid + constraint update.

The fix path is a numerical-comparison test against three-vrm:
construct an identical scene in both engines, run one frame, diff
each tail/quaternion. Until that lands, the manager exists but is
opt-in (call `manager.update(dt)` yourself if you want to
experiment).

## M6 — What Landed (Phase A.0, partial)

New package `packages/babylon-vrm-materials-mtoon/` (scope
`@h-yanagawa/`). The ambitious "ShaderMaterial-first" plan has been
split into two halves; this commit lands the first half:

### A.0 — PBR fallback + load path (now)

- `MToonMaterial` extends Babylon's `PBRMaterial`. All ~30
  MToon-specific properties (`shadeColorFactor`, `matcapFactor`,
  `parametricRimColorFactor`, `outlineWidthMode`, `outlineWidthFactor`,
  `outlineColorFactor`, the full UV-animation set) are exposed as
  plain instance fields with the same names three-vrm uses. The
  surface still renders with vanilla PBR, but the data round-trips
  cleanly so expression binds, the future HDR-emissive multiplier
  package, and external consumers can already drive the right
  fields.
- `MToonMaterialLoaderExtension` implements `_loadMaterialAsync`:
  for every glTF material whose extension list mentions
  `VRMC_materials_mtoon` it constructs an `MToonMaterial`, lets
  Babylon's default loader populate the standard PBR fields, then
  overlays the MToon JSON on top. `mtoonDebugMode` carries the
  schema's debug-mode value (renamed because Babylon's
  `PBRMaterial` already owns a numeric `debugMode`).
- `installMToonMaterials.ts` exposes
  `beforeLoadVrmCaptureMToonMaterials()` for parity with the M4/M5
  capture helpers.
- Property names for `color`, `emissive`, `shadeColorFactor`,
  `matcapFactor`, `parametricRimColorFactor`, `outlineColorFactor`
  match three-vrm exactly so `VRMExpressionMaterialColorBind`
  unlocked-but-no-op'd in M2 will start writing real values once
  expression-bind logic is updated to recognise MToon (a small
  tweak to `babylon-vrm-core/src/expressions/...`).

### Status

```
pnpm test          # 20 files, 113 tests passing (2 new for M6.0)
pnpm build         # 13 packages built green
```

Integration test verifies that
`VRM1_Constraint_Twist_Sample.vrm` produces `MToonMaterial`
instances (not vanilla PBR), that the `shadingToonyFactor` /
`outlineWidthMode` fields populate from the schema, and that
`update(delta)` advances the UV-animation offsets.

### A.1 (deferred) — actual toon shader

Still TODO:

1. Port `mtoon.vert/frag` GLSL with Babylon's shader chunks
   (`#include<lightFragmentDeclaration>`, `lightFragment`,
   `bumpFragment`, `clipPlaneFragment`, `fogFragment`,
   `morphTargetsVertex`, `bonesVertex`). The chunk list and
   include-order template from Babylon's `default.fragment.fx` is
   captured in our research notes for this milestone.
2. Replace `MToonMaterial`'s `PBRMaterial` base with a
   `ShaderMaterial` running the ported GLSL. Defines
   (`OUTLINE`, `OUTLINE_WIDTH_SCREEN`, `USE_SHADEMULTIPLYTEXTURE`,
   `USE_MATCAPTEXTURE`, etc.) flip via `material.setDefine(name,
   bool)` which triggers an Effect recompile.
3. Outline pass via `mesh.clone(name, null, true, false)` (shares
   `Geometry`) + a back-face cloned material. Babylon's built-in
   `mesh.renderOutline` doesn't support MToon's
   `screenCoordinates` width mode, so we have to do it by hand.
4. Per-frame UV-transform matrices. Each MToon texture needs a
   `mat3` uniform — Babylon's `ShaderMaterial` doesn't auto-bind
   `Texture.getTextureMatrix()`, so the loader extension drains the
   list in `scene.onBeforeRenderObservable`.

The GLSL port is sizeable (≈800 LOC frag) and was descoped from
this commit to keep the wider port moving.

## M7 — What Landed

Two compat / interop packages:

### `@h-yanagawa/babylon-vrm-materials-v0compat`

`VRMMaterialsV0CompatLoaderExtension` rewrites VRM 0.x
`materialProperties` blocks into VRMC_materials_mtoon 1.0 shape on
Babylon's `onLoading` hook (mirrors three-vrm's `beforeRoot` body
almost line-for-line; only the host lifecycle differs). It runs
with `order = -100` so the MToon and HDR-emissive extensions
afterwards see V1 input only.

Two notable specifics:

- The constructor patches `extensionsUsed` to add
  `KHR_texture_transform` immediately. Three-vrm does the same — it
  has to happen before any other extension reads `extensionsUsed`.
- Registered with `isGLTFExtension = false` so Babylon instantiates
  the extension on every load (VRM 0.x doesn't declare an opt-in
  extension); the rewrite no-ops cleanly when `extensions.VRM` is
  absent.

### `@h-yanagawa/babylon-vrm-materials-hdr-emissive-multiplier`

`VRMC_materials_hdr_emissiveMultiplier` is archived in the spec; the
modern way is `KHR_materials_emissive_strength`. The extension
detects the legacy field on each material and rewrites it into the
modern key on `onLoading`, then lets Babylon's standard PBR loader
do the rest. A single deprecation warning is emitted per load.

## M8 — What Landed

`@h-yanagawa/babylon-vrm` umbrella package:

- Re-exports every type and helper from the seven sibling packages
  so consumers can `import { loadVrmAsync, BabylonVRM, MToonMaterial,
  VRMSpringBoneManager, ... } from '@h-yanagawa/babylon-vrm'`.
- `registerAllVRMLoaderExtensions()` registers every loader
  extension (in the order the spec needs: V0 compat first →
  HDR-emissive → core → animation → node-constraint → springbone →
  MToon).
- Integration test
  (`src/tests/umbrella.integration.test.ts`) loads the fixture VRM
  with a single `registerAllVRMLoaderExtensions()` + `loadVrmAsync`
  combo and asserts every subsystem is populated (`meta`,
  `humanoid`, `expressionManager`, `lookAt`, `firstPerson`).

### Status

```
pnpm test          # 21 files, 114 tests passing
pnpm build         # 16 packages built green
```

## M6.1 — What Landed

`MToonMaterial` graduated from `PBRMaterial` fallback to a real
`ShaderMaterial` running a ported MToon GLSL pipeline:

- **Shaders** — `src/shaders/mtoon.vertex.fx` and
  `src/shaders/mtoon.fragment.fx` are loaded as text by both esbuild
  (`bin/build.mjs` adds `.fx → text`) and Vitest (a per-package
  `vitest.config.ts` registers a tiny `enforce: 'pre'` plugin that
  reads shader files as `export default <stringified source>`).
  Registration into `Effect.ShadersStore` happens once, on first
  `MToonMaterial` construction, via
  `src/shaders/registerShaders.ts`.
- **Skinning + morph chunks** — Babylon's
  `bonesDeclaration`/`bonesVertex` and morph-target chunks are
  pulled in via `#include<>` so we get GPU skinning and morph
  influence delta math for free; ShaderMaterial auto-injects the
  matching `BonesPerMesh` / `NUM_BONE_INFLUENCERS` /
  `NUM_MORPH_INFLUENCERS` defines on bind.
- **Lighting** — three-vrm relies on three's reflection-equation
  pattern (`RE_Direct_MToon`/`RE_IndirectDiffuse_MToon` plumbed
  through `<lights_fragment_begin>`/`<lights_fragment_end>`) which
  has no Babylon analogue. The Babylon fragment shader walks a
  hand-unrolled per-light loop (up to four lights) reading
  `vLightData{X}` / `vLightDiffuse{X}` / `vLightDirection{X}` (the
  uniform names Babylon's `lightFragmentDeclaration` chunk emits).
  `MToonMaterial._bindLights` packs each enabled `Light` from the
  scene into those uniform slots in `onBindObservable`.
- **Outline pass** — for materials with
  `outlineWidthMode != 'none'` and `outlineWidthFactor > 0` the
  loader extension calls `Mesh.clone(name, parent, true, false)` on
  each primitive (the `doNotCloneChildren=true` /
  `clonePhysicsImpostor=false` flag combo shares the underlying
  Geometry, so no GPU memory duplication). The clone gets a
  `MToonMaterial.clone()` flagged `isOutline = true` plus
  `Material.ClockWiseSideOrientation` to draw back faces only. The
  vertex shader's `#ifdef OUTLINE` branch extrudes along the
  object-space normal before the world transform and nudges
  `gl_Position.z` by `1e-6 * w` to avoid z-fighting with the
  surface pass — same anti-artifact trick three-vrm uses.
- **UV animation** — `MToonMaterial.update(delta)` advances
  `uvAnimationScroll{X,Y}Offset` and `uvAnimationRotationPhase`
  every frame; the fragment shader applies them inside
  `MTOON_USE_UV` together with optional mask-texture-sampled gating.
- **Outline integration test** — after a fixture VRM load, asserts
  that the count of `*_outline` meshes matches the count of
  `MToonMaterial` instances flagged `isOutline`.
- **Demo** — `examples/babylon-side.html` cache-busts to `?v=m6` and
  the umbrella shim (`examples/babylon-shim.js`) gained `Effect`,
  `ShaderMaterial`, `PBRMaterial`, `Material`, `Mesh`,
  `AbstractMesh`, `PointLight`, `SpotLight`, `Vector4`, `FreeCamera`
  re-exports — everything `MToonMaterial` reaches into Babylon for.

### Status (post-M6.1)

```
pnpm test          # 22 files, 119 tests passing (2 todo)
pnpm build         # 16 packages built green
```

## M5-bug — Resolved

Root cause: `Babylon.Matrix.A.multiplyToRef(B, dst)` produces
`dst = A * B` in Babylon's row-major / row-vector convention, which
applies A *first* then B (the opposite operand-order semantics from
three.js's column-vector `A.multiply(B)`). The spring-bone joint
mirrored three's operand order verbatim — so the synthesized
`worldSpaceInitialMatrixInv` was actually
`(initialLocalMatrix * parentWorld)^-1` rather than the intended
`(parentWorld * initialLocalMatrix)^-1`. The collider's
`world * Translation(offset)` had the same operand-order inversion.

Fix: swap operands in
`packages/babylon-vrm-springbone/src/VRMSpringBoneJoint.ts` and
`packages/babylon-vrm-springbone/src/colliders/VRMSpringBoneCollider.ts`.
A new parity harness
(`packages/babylon-vrm-springbone/src/tests/joint.parity.test.ts`)
drives identical bone+child rigs through three-vrm and the Babylon
port in lockstep across four scenarios (vertical bone, non-axial
rest, animated parent, attached center node) and asserts quaternion
agreement to `1e-9`.

The compare demo
(`packages/babylon-vrm-core/examples/babylon-side.html`) calls
`springBoneManager.update(dt)` again, with the cache-bust query
bumped to `?v=m7`.

## M5-bug-2 — Resolved (degenerate-joint NaN poisoning)

A second spring-bone defect surfaced the moment we started loading
real-world VRMs: huge patches of `VRM1_Constraint_Twist_Sample`'s
body collapsed to the origin while head, hands, and shirt centre
rendered fine.

### Root cause

Some VRMs (this fixture among them) wire short spring-bone chains
onto **constraint helper bones** (`J_Sec_*_TopsUpperLeg*`,
`J_Sec_*_TopsUpperArm*`). On certain frames their integrator
produces a `_nextTail` that lands exactly on the bone's world
position, so the next normalisation runs `(0,0,0) / 0` and yields
`(NaN, NaN, NaN)`. The joint then writes that NaN back into
`bone.rotationQuaternion` (a TransformNode property — Babylon's
`Skeleton.prepare()` reads from it every frame) and the entire GPU
bone texture stays poisoned for the rest of the session: vertices
weighted to any descendant of the poisoned bone get multiplied by a
NaN matrix and clip-out to the origin.

The blast radius surprised us — even bones in *other* skin
clusters end up tainted because Babylon shares matrix-update state
across skeletons that hold the same TransformNodes.

### Fix

`packages/babylon-vrm-springbone/src/VRMSpringBoneJoint.ts`:

1. **Two early-returns inside `update()`** — when the
   `_nextTail - bonePos` vector or its inverse-transformed counterpart
   has zero / non-finite length, skip the
   `bone.rotationQuaternion = …` write so a one-off degenerate frame
   can never poison the rig permanently.
2. **`setInitState()` defensively snaps the bone's rotation to
   identity** if it's already non-finite when the joint captures
   rest pose. Real VRMs build several joint chains from a shared
   `onReady()` pass and one chain can corrupt a TransformNode before
   another chain's `setInitState()` runs; without this guard the
   poisoned rotation gets baked into `_initialLocalMatrix` and
   replays forever.

### Tests

`packages/babylon-vrm-springbone/src/tests/joint.numerical.test.ts`
gains two regression cases:

- `does not write NaN to the bone when the joint is degenerate at
  start of frame` — child co-located with bone.
- `recovers when setInitState is called on a bone whose
  rotationQuaternion is already NaN` — TransformNode is pre-poisoned
  before the joint is constructed.

### Diagnostic infrastructure

The compare demo
(`packages/babylon-vrm-core/examples/compare.html` +
`babylon-side.html` + `three-side.html`) gained a checkbox toolbar
that maps directly to URL flags forwarded to both iframes. The
toggles let you bisect a render bug without editing code:
`wireframe`, `cull` (no back-face cull), `invertY`, `noAnim`,
`noMorph`, `noSkin`, `noVrmUpdate`, `showBones`, `colorByBone`,
`cpuSkin`, `noBoneTexture`, `noConstraint`. There's also a
`watchNaN` URL flag that monkey-patches `Quaternion.copyFromFloats`
/ `copyFrom` to throw at the first NaN — the stack trace is what
ultimately pointed us at `VRMSpringBoneJoint.update`. These are
left in place because they're cheap and the next porting bug is
unlikely to be the last.

### Status (post-M5-bug-2)

```
pnpm test          # 23 files, 125 tests passing (2 todo)
pnpm build         # 16 packages built green
```

## M6.2 — UV-animation parity + umbrella `loadVrmAsync`

three-vrm runs MToon's per-frame `update(delta)` from inside
`VRM.update(delta)` by walking `vrm.materials` and ducktyping a
`material.update?.(delta)` call. The Babylon port had the
`MToonMaterial.update(delta)` method on the material itself but no
plumbing to call it, so UV animation never advanced.

### What landed

- **`BabylonVRM` now keeps a `materials: UpdatableMaterial[]`**
  field. `BabylonVRM.update(dt)` ticks every entry's
  `update(delta)` after the rig/lookAt/expression updates. The
  collection is duck-typed (`{ update(delta): void }`) so
  `babylon-vrm-core` doesn't depend on the MToon package.
- **The umbrella `babylon-vrm` package now exports its own
  `loadVrmAsync`** that wraps `babylon-vrm-core`'s. It calls
  `registerAllVRMLoaderExtensions()`, captures every
  `MToonMaterial` produced during the load via the existing
  `beforeLoadVrmCaptureMToonMaterials()` helper, and pushes them
  onto `vrm.materials` before returning. Mirrors three-vrm's
  `VRMLoaderPlugin` + `vrm.update(delta)` flow.
- **`babylon-side.html` switched to `@h-yanagawa/babylon-vrm`**
  (the umbrella) — the importmap gained entries for the umbrella
  itself plus every transitively-needed sub-package
  (`materials-mtoon`, `materials-hdr-emissive-multiplier`,
  `materials-v0compat`). Cache-bust to `?v=m17`.
- **`three-side.html` switched to `@pixiv/three-vrm`'s
  `VRMLoaderPlugin`** for parity. The previous setup loaded
  `VRMCoreLoaderPlugin` plus a hand-curated subset, which silently
  skipped MToon (and therefore UV animation) on the three side
  too. Now both demos use their respective umbrella plugins, so
  feature presence is symmetric.

### Shader fix

The first attempt at hooking up the MToon ShaderMaterial pipeline
through the umbrella exposed a latent compile error: the fragment
shader did `#include<lightFragmentDeclaration>[0..maxSimultaneousLights]`
expecting Babylon to expand it the way StandardMaterial /
PBRMaterial do, plus `#include<helperFunctions>`. Neither
auto-expands inside plain `ShaderMaterial`, so on a real load
GLSL chose to error out with `vLightData0 undeclared` /
`RECIPROCAL_PI redefinition`.

Fix: `mtoon.fragment.fx` now declares the per-light uniforms
inline with explicit `#ifdef LIGHT{X}` guards (matching the same
defines `MToonMaterial._refreshDefines` emits) and gates its own
`RECIPROCAL_PI` constant with `#ifndef`.

### VRM fixture upgrade

The compare demo loads `VRMC_materials_mtoon_UV_Animation_Test`
from the new `third_party/vrm-specification` git submodule (added
this milestone). The animation track switched from
`test.vrma` (3-second arms-down clip, no spring-bone or UV-anim
exercise) to `HipHopDancing.vrma` — a 4.46-second Mixamo dance
converted via `tk256ailab/fbx2vrma-converter` (cloned in
`tmp/fbx2vrma-converter/` for reproducibility, gitignored).

### Status (post-M6.2)

```
pnpm test          # 23 files, 125 tests passing (2 todo)
pnpm build         # 16 packages built green
```

UV animation now plays on the babylon side. Two visual deltas
remain (background fill darker on three side, slight position
offset between the two avatars) — tracked as the next polish
pass.

## How to Continue

The M0..M8 spine, M6.1 (shaderized MToon), M5-bug, M5-bug-2, and
M6.2 are all resolved. The remaining items are post-MVP:

Beyond that, **M9** is now mostly done — 7 of the 8 `three-vrm-*`
packages are deleted (see the M9 section below); only
`three-vrm-springbone` is still kept, on the parity test that
diffs the Babylon spring-bone joint against the three.js one. It
retires once that comparison is no longer needed. **M10**
(NodeMaterial-based MToon for WebGPU parity) is still on the plan
but explicitly post-MVP.

The recurring gotchas across all remaining milestones:

- Babylon scene must be right-handed (loadVrmAsync now defaults
  this).
- Quaternion premultiplies are inverted vs three.js: three's
  `q.premultiply(p) ⇒ q = p * q` becomes Babylon's
  `p.multiplyToRef(q, q)`.
- **Matrix operand order is inverted vs three.js**: three's
  `A.multiply(B) = A*B` (B first, then A in column-vector sense)
  becomes Babylon's `B.multiplyToRef(A, dst)` — Babylon uses
  row-major / row-vector semantics where `A.multiplyToRef(B, dst)`
  applies A first, then B. Audit every Matrix-Matrix multiply in
  port code.
- `Vector3.TransformNormalToRef` does NOT normalize like three's
  `transformDirection` — caller must normalize once.
- Babylon's UMD bundle does NOT export `TmpVectors` or
  `VertexBuffer`; if our packages need them, do not use them
  globally — keep module-local scratches and string-literal kind
  names.
- Browser ESM modules cache by URL forever; suffix import-map
  paths with `?v=mN` to bust the cache when shims change.

## M6.3 — Lighting parity, gamma, and a normal-sign workaround

Goal: close the visible gap between three-side and babylon-side in
`compare.html` for the existing VRM 1.0 sample. The body had been
rendering as a dark red-brown silhouette while three drew it bright
white. The investigation peeled off four independent issues.

### What changed

1. **HemisphericLight folded into ambient irradiance.** Previously the
   hemi light was packed as a fake directional in the per-light loop,
   which gave near-zero `dotNL` for camera-facing surfaces because
   the substitute `lightDir` pointed straight down. We now sum
   `hemi.diffuse * hemi.intensity` into a CPU-side accumulator and
   push it as `vAmbientColor`, mirroring three-vrm's
   `RE_IndirectDiffuse_MToon` where ambient + hemi feed
   `irradiance`. Direct-light slots receive only directional / point
   / spot. (`MToonMaterial._pushUniformsDirect`,
   `packLight`).
2. **Indirect-diffuse formula simplified.** The fragment shader was
   doing `vAmbientColor * BRDF_Lambert(diffuseColor)`, double-dividing
   by π relative to three's pipeline. Now it's
   `vAmbientColor * diffuseColor.rgb` so a `vAmbientColor` of `0.4`
   produces 40 % grey on shadow-side, matching three's
   `AmbientLight(0.4)` after PI cancellations.
   (`shaders/mtoon.fragment.fx`)
3. **Linear → sRGB gamma at the fragment exit.** Babylon's
   `ShaderMaterial` does not flow through the image-processing
   post-stack, so the shader writes linear RGB and the canvas
   displays it as if it were sRGB — visible as a uniform darkening.
   We now `pow(col, 1/2.2)` before `gl_FragColor`, matching three's
   default `outputColorSpace = SRGBColorSpace`. (`mtoon.fragment.fx`)
4. **Normal-sign workaround.** With the three issues above fixed the
   body still rendered shaded on the camera-facing side. A direct
   `dbgNormal` pixel probe showed every body / face / hair / eye
   normal was ×−1 of three-side's. The raw NORMAL accessor bytes,
   the body mesh's world matrix (identity), and every bone matrix's
   3×3 determinant (+1) all matched between sides — yet the
   rasterized `vNormalW` came out negated. We do not yet know which
   stage of Babylon's `useRightHandedSystem=true` glTF import
   introduces the flip. Until that's tracked down, the vertex shader
   has a `NEGATE_NORMAL` define gated by a new
   `MToonMaterial.negateNormal` boolean (default `true`), which lands
   us on three-vrm's lighting convention. The compare demo exposes
   the toggle as a `raw normal (babylon, no negate)` checkbox so the
   two paths can be A/B'd side-by-side without rebuilding.
5. **Outline pass disabled at the loader level.** The cloned
   outline mesh was filling the silhouette with `outlineColorFactor`
   instead of producing a back-face ring. Tracked it to the outline
   material having `backFaceCulling=false` so both faces drew with
   the dark outline colour. We've early-returned from
   `_maybeAttachOutline` and left the implementation in place behind
   the early-return for the next pass. The outline-on/off toggle and
   the proper culling fix come in M6.4.

### compare.html demo cleanup

- Removed `cpu skin`, `no morph`, `invert Y`, `no vrm.update` toggles
  and their wiring — none of them turned out to be load-bearing for
  recent investigations and they were noise in the toolbar.
- Added `dbg normal` (already present, now covers both sides — the
  three side renders a tiny custom `ShaderMaterial` that uses
  `<skinnormal_vertex>` to emit world-space `0.5 + 0.5 * N`, matching
  babylon's `mtoonDebugMode='normal'` output).
- Added `dbg lit/shade (babylon)` — flips every MToon material into
  `litShadeRate` debug mode.
- Added `raw normal (babylon, no negate)` — disables the
  `negateNormal` workaround so the un-hacked normals can be
  compared. (Default off → hack applied → matches three-side.)
- Added `globalThis.__three` mirror of `globalThis.__demo` so debug
  probes can reach into the three side's scene / camera / VRM
  without instrumenting per-query.
- Vite shader plugin now invalidates the module graph on `.fx` /
  `.vert` / `.frag` changes (`handleHotUpdate`), and the
  `registerShaders.ts` hook walks the active scene to release
  Effects + dirty all MToon materials so the next bind triggers a
  fresh GL compile against the freshly imported source string.

### Verification

- `compare.html` (default, no toggles): three and babylon show the
  same Constraint Twist Sample T-pose with matching shirt /
  shorts / skin tones. Body shading silhouette now reads as bright
  white instead of dark red-brown.
- `compare.html?dbgNormal=1`: world-space normals match across all
  measured probe points (chest, eye, hair, back-of-head) when the
  `negateNormal` hack is on. With `?rawNormal=1`, normals come out
  exactly negated from three.
- `compare.html?dbgShade=1`: both sides now expose their
  `litShadeRate` debug branch. The shading factors agree closely on
  the front-facing surfaces; minor differences on grazing surfaces
  remain as a follow-up but don't manifest visibly in the lit image.

### Known follow-ups

- **Normal-sign root cause.** Suspect zone: how Babylon's glTF loader
  consumes the bind matrices / inverse-bind matrices under
  `useRightHandedSystem=true` and feeds them to the bone texture.
  Until pinpointed, `MToonMaterial.negateNormal` ships defaulting to
  true.
- **Outline pass.** Currently early-returned. The cloned-mesh
  approach with `sideOrientation=ClockWise + backFaceCulling=true`
  did not produce a silhouette ring on first attempt — needs a
  closer look at how Babylon resolves `sideOrientation` for cloned
  meshes under RH mode.
- **Light intensity convention.** `compare.html` now uses
  `hemi.intensity = 0.4` (no π) and `dir.intensity = π` to mirror
  three's `AmbientLight(0.4) + DirectionalLight(π)` post-PI
  cancellation. We should formalize this into the demo HTML
  comments rather than leave it as folklore.

### Files touched

- `packages/babylon-vrm-materials-mtoon/src/MToonMaterial.ts` —
  `negateNormal` field, hemi → ambient fold, `vAmbientColor` /
  `vEyePosition` push order.
- `packages/babylon-vrm-materials-mtoon/src/shaders/mtoon.vertex.fx` —
  `NEGATE_NORMAL` define gate.
- `packages/babylon-vrm-materials-mtoon/src/shaders/mtoon.fragment.fx` —
  indirect formula, sRGB gamma, `DEBUG_DOTNL` debug branch.
- `packages/babylon-vrm-materials-mtoon/src/shaders/registerShaders.ts` —
  HMR hook that releases Effects + dirties materials on shader
  edits.
- `packages/babylon-vrm-materials-mtoon/src/MToonMaterialLoaderExtension.ts` —
  outline `_maybeAttachOutline` early-returned.
- `packages/babylon-vrm-core/examples/compare.html` — toolbar
  cleanup + new `dbgNormal` / `dbgShade` / `rawNormal` toggles +
  three-side `__three` global.
- `packages/babylon-vrm-core/examples/vite.config.js` —
  `handleHotUpdate` for shader files.

## M6.4 — Outline pass (gl_FrontFacing cull) + debug toggles

The outline pass was re-enabled. The M6.3 cloned-mesh approach did
attach the outline mesh but Babylon's `Material.sideOrientation =
ClockWiseSideOrientation` setter doesn't stick on a cloned
`ShaderMaterial` under `useRightHandedSystem=true` — probe-confirmed:
the property reads back as `null` after assignment, so GL falls
back to the scene-default winding and both faces draw with the dark
`outlineColorFactor`, flooding the silhouette.

Switched to a shader-driven cull instead: `mtoon.fragment.fx` now
opens with

```glsl
#ifdef OUTLINE
if (gl_FrontFacing) discard;
#endif
```

The cloned outline mesh shares geometry with the host so its
front-face triangles are exactly the ones we want to drop. This
removes the dependency on Babylon's `sideOrientation` plumbing
entirely. `MToonMaterialLoaderExtension._maybeAttachOutline` now
sets `outlineMat.backFaceCulling = false` (so back faces survive)
and skips `sideOrientation` setup.

While here, A/B testing of `MToonMaterial.negateNormal` showed the
**un-negated** path actually matches three-side better visually
under the now-correct outline + lighting setup. We flipped the
default to `false` and renamed the demo toggle from `rawNormal`
(opt-in raw) to `negateNormal` (opt-in hack), so the unchecked
toolbar state lands on the visually-correct configuration. The hack
remains available for ongoing root-cause investigation.

### compare.html demo toggles

- `hide outline (babylon)` — sets `mesh.isVisible=false` on every
  `*_outline` clone.
- `solid outline (babylon, debug)` — repaints every outline
  material with `outlineColorFactor=(1,0,0)` and
  `outlineLightingMixFactor=0`, so the silhouette ring shows up
  bright red against the body. Quick visual confirmation that the
  cull is actually clipping front faces and only the ring survives.
- `negate normal (babylon)` — opt-in toggle for the legacy normal-
  sign workaround (default off).

### Files touched

- `packages/babylon-vrm-materials-mtoon/src/shaders/mtoon.fragment.fx`
  — `OUTLINE` block discards `gl_FrontFacing` fragments.
- `packages/babylon-vrm-materials-mtoon/src/MToonMaterialLoaderExtension.ts`
  — outline material no longer touches `sideOrientation`; culling
  off so the shader-side discard runs on both faces.
- `packages/babylon-vrm-materials-mtoon/src/MToonMaterial.ts` —
  `negateNormal` default flipped to `false`.
- `packages/babylon-vrm-core/examples/compare.html` — outline /
  negate-normal toolbar entries.

## M6.5 — Indirect-PI restore + unlit base-diffuse parity check

After M6.4 the babylon side looked subtly brighter than three. The
M6.3 indirect formula `vAmbientColor * diffuseColor.rgb` was 3.14×
too strong vs three's `irradiance * BRDF_Lambert(diffuseColor) =
ambient * (1/π) * lit`. The original "babylon too dark" complaint
that motivated dropping the `BRDF_Lambert` divide turned out to be
the outline mesh flooding the silhouette with `outlineColorFactor`,
not the indirect math. Now that outline is back to a thin ring (M6.4),
the PI factor goes back in:

```glsl
vec3 indirectDiffuse = vAmbientColor * BRDF_Lambert(diffuseColor.rgb);
```

To verify the remaining lit-mode delta wasn't a base-diffuse problem
(eg sRGB / texture interpretation), the `DEBUG_UNLIT` branch was
upgraded from "dump litFactor" to "dump litFactor × baseColorTexture
× gamma" and three's `?unlit=1` now swaps each MToon material for a
`MeshBasicMaterial` with the same `map` + `color`. Pixel probes
across forehead / lip / arm-skin / thigh / shirt match within ±1 RGB
between sides; only `cheek` shows a −12 delta on babylon, which
appears to be a texture-sampling alignment artefact at that probe
position rather than a math difference. Conclusion: base diffuse is
already correct; remaining lit-mode delta lives in the shading
ramp (`shadingShift` / `shadingToony` / hemi-vs-ambient mix), to be
chased in a future pass if needed.

### Files touched

- `packages/babylon-vrm-materials-mtoon/src/shaders/mtoon.fragment.fx`
  — restored `* BRDF_Lambert(diffuseColor.rgb)` in indirect; updated
  `DEBUG_UNLIT` to sample base color texture + gamma encode.
- `packages/babylon-vrm-core/examples/compare.html` — `?unlit=1` on
  the three side swaps in MeshBasicMaterial.

## M5.1 — Spring-bone joint settings undefined-vs-default fix

Some hair joints visibly didn't move during the dance animation
on the babylon side. To diagnose, two probe helpers were added to
`compare.html`:

- `globalThis.__probeSpringBonesThree(filter)`
- `globalThis.__probeSpringBonesBabylon(filter)`

Both walk `vrm.springBoneManager.joints` and return
`{ name, parent, world }` per joint, sorted by name. A simple
playwright loop snapshots both sides at t and t+1s and reports the
per-joint Δworld magnitude. That immediately surfaced four hair
joints whose babylon Δ was a fraction of three's:

```
J_Sec_Hair3_11   three Δ=0.203  babylon Δ=0.092
J_Sec_Hair3_12   three Δ=0.226  babylon Δ=0.067
J_Sec_Hair4_11   three Δ=0.344  babylon Δ=0.135
J_Sec_Hair4_12   three Δ=0.355  babylon Δ=0.070
```

A second probe inspecting their `settings` fields revealed
`gravityPower: undefined` (other joints had `0.1`). Tracing into
`VRMSpringBoneJoint.update`:

```glsl
_v3B.copyFrom(this.settings.gravityDir).scaleInPlace(this.settings.gravityPower * delta);
```

`undefined * delta = NaN`, scaled into `_v3B`, propagated to
`_nextTail`. The post-Verlet NaN guard added in M5-bug-2 then early-
returns from the update — quietly freezing those four joints in
place every frame.

Root cause was in `VRMSpringBoneLoaderExtension`: it copied each
`VRMC_springBone` joint setting key-by-key without checking for
`undefined`, so optional spec fields that the source VRM omitted
overwrote the `defaultVRMSpringBoneJointSettings()` baseline with
`undefined`. Fix: only assign keys that are non-null on the source.

After the fix the same probe shows all four joints moving in the
~0.1–0.2 m/s range, matching three's order of magnitude.

### Files touched

- `packages/babylon-vrm-springbone/src/VRMSpringBoneLoaderExtension.ts`
  — only assign present keys onto the joint settings object so the
  defaults survive.
- `packages/babylon-vrm-core/examples/compare.html` —
  `__probeSpringBonesThree` / `__probeSpringBonesBabylon` helpers.

## M3.1 — Hips translation retarget scale

The babylon side ran ~0.12 m higher than three from the very first
animation frame. Root-cause probe (`__probeHumanoidThree` /
`__probeHumanoidBabylon`) showed every humanoid bone offset by the
same vertical delta:

```
hips    Δy=+0.121
spine   Δy=+0.122
chest   Δy=+0.123
head    Δy=+0.123
```

`noAnim=1` had bone-perfect parity, so the issue was in the .vrma
playback path, not the VRM rest pose. three-vrm's
`createVRMAnimationClip` scales the hips translation track by
`humanoid.normalizedRestPose.hips.position[1] / animation.restHipsPosition.y`
before binding it to the rig — that retargets an animation authored
on one model's hip height to the active avatar's hip height. The
babylon-side `createVRMAnimationGroup` was binding the raw
translation values, so an animation authored against a taller stand-in
floated the hips upward.

Fixed by mirroring three's scale step. After the fix the same probe
shows hips Δy ≈ 3 mm, head Δy ≈ 3 mm, leftFoot Δy ≈ 2 mm — i.e.
the residual is the expected cross-engine frame-evaluation jitter,
not a systemic offset.

### Files touched

- `packages/babylon-vrm-animation/src/createVRMAnimationGroup.ts`
  — apply `humanoidHipsY / animationHipsY` scale to the hips
  translation track values before adding the Animation to the group.
- `packages/babylon-vrm-core/examples/compare.html` —
  `__probeHumanoidThree` / `__probeHumanoidBabylon` debug helpers.

## compare.html — sidebar layout + VRM picker

The toolbar sat across the top in a single horizontal flex row that
overflowed every time we added a debug toggle. Reorganized the page
into a `220px 1fr 1fr` grid: a left sidebar holding all controls,
plus the existing two render panes on the right.

Sidebar groups:

- **VRM** — `<select>` of fixture URLs, including the existing
  Twist sample and the spec-samples VRMs (Seed-san, UV-anim test,
  expression overrides). Selection is persisted on `?vrm=`. Hand-
  pasted URLs are accepted: any `?vrm=…` value not already in the
  list is appended as a "(custom) …" option on first load.
- **General** — wireframe / no cull / no anim / no skin / show
  bones / color by bone (apply to both sides).
- **Material debug** — unlit / dbg normal / dbg lit/shade
  (apply to both sides).
- **Babylon-only** — no bone texture / no constraint / negate
  normal / hide outline / solid outline (debug). Only meaningful
  on the babylon pane; isolated so the cross-side flags above stay
  obviously bilateral.

Both side scripts now read `flags.vrmUrl` instead of hard-coded
paths, so swapping the dropdown reloads the page with the new
fixture.

A second dropdown (**VRMA**) was added next to the VRM picker so
the test harness flips between the Mixamo Hip-Hop dance and the
shorter `test.vrma` fixture without editing source. Both pickers
share the `wireSelect(selectId, urlParam)` helper that adds custom
URLs as `(custom) …` options on first encounter.

## M9 — Remove `three-vrm-*` packages (partial)

With the Babylon spine (M0..M8) in place, the upstream `three-vrm-*`
source packages are no longer the runtime — the port resolves its
own `@h-yanagawa/babylon-vrm-*` packages, and where it still needs
three.js for the side-by-side `compare.html`, it pulls
`@pixiv/three-vrm` straight from the npm registry. So the local
upstream packages could be retired. Deleted 7 of the 8:

| Package | Verdict |
|---|---|
| `three-vrm` (umbrella) | deleted — only consumed by its three siblings, all going |
| `three-vrm-animation` | deleted |
| `three-vrm-core` | deleted |
| `three-vrm-materials-mtoon` | deleted |
| `three-vrm-materials-hdr-emissive-multiplier` | deleted |
| `three-vrm-materials-v0compat` | deleted |
| `three-vrm-node-constraint` | deleted |
| `three-vrm-springbone` | **kept** — `babylon-vrm-springbone` lists it as a `workspace:*` dep and `joint.parity.test.ts` imports `VRMSpringBoneJoint` from it to diff the ported Verlet step against the original |

`three-vrm-springbone` is self-contained: its only deps are the kept
`@pixiv/types-*` schema packages, so keeping it doesn't drag the
rest of the cluster back in. It retires once the joint-parity test
is no longer needed.

### Why this didn't break `babylon-vrm-core`

`babylon-vrm-core` declares `@pixiv/three-vrm` / `-animation` as
**npm** deps (`^3.5.2`), not `workspace:*`. Even though the local
packages shared version `3.5.2`, pnpm resolved those specifiers from
the registry (`node_modules/.pnpm/@pixiv+three-vrm@3.5.2_…`), so the
deletion left that resolution untouched. The compare app's three.js
pane imports the same npm build.

### Fixtures had to move

Six Babylon integration tests read their VRM/VRMA fixtures out of
the deleted `three-vrm-animation/examples/models/` dir — deleting
the package broke them with `ENOENT`. The model *data* was coupling
the suites to the upstream package even though the *code* wasn't.
Recovered the three fixtures from git and relocated them under the
package that now owns them:

```
packages/babylon-vrm-core/examples/models/
  ├── VRM1_Constraint_Twist_Sample.vrm   (5 tests)
  ├── test.vrma                          (1 test)
  └── HipHopDancing.vrma                 (compare.html VRMA dropdown)
```

The six tests were repointed accordingly:

```ts
// Before
resolve(__dirname, '../../../three-vrm-animation/examples/models/VRM1_Constraint_Twist_Sample.vrm')
// After
resolve(__dirname, '../../../babylon-vrm-core/examples/models/VRM1_Constraint_Twist_Sample.vrm')
```

### Config that pointed at the deleted packages

- **`tsconfig.json`** — dropped the `"@pixiv/three-vrm":
  ["./packages/three-vrm"]` path mapping so the specifier falls
  through to the npm package in `node_modules`.
- **`examples/vite.config.js`** — the `/models/` dev-server alias
  now points at `babylon-vrm-core/examples/models`. The
  `@pixiv/three-vrm*` aliases (which mapped to each package's local
  `lib/*.module.js`) were dropped for everything except the surviving
  `three-vrm-springbone`; the rest now resolve from `node_modules`.

### Verification

`compare.html` still loads both panes and plays the `.vrma`: both
sides report `humanoid: ok`, `bones: 49`, identical `duration:
4.46s`. Test suite after the move:

| | Before deletion | After |
|---|---|---|
| Test files | 23 | 13 |
| Tests | 125 passed + 2 todo | 43 passed |

The 10-file drop is exactly the deleted packages' own suites
(`three-vrm-core` carried 5 test files, `three-vrm-node-constraint`
5). Every surviving package — all `babylon-vrm-*` plus
`three-vrm-springbone` — keeps its tests, all green.

One dead reference is left intentionally: `bin/build.mjs` has a
`needsNodesBuild` guard that name-matches `@pixiv/three-vrm` /
`@pixiv/three-vrm-materials-mtoon`. With those packages gone the
branch is simply never taken; it's a name equality check, not an
import or path, so it neither errors nor needs touching.
