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
| M1 | `babylon-vrm-core` — loader plugin, humanoid, meta | pending |
| M2 | Expressions / LookAt / FirstPerson | pending |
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

## How to Continue

Pick up at M1 in `packages/babylon-vrm-core/src/`:

1. Port `VRMCoreLoaderPlugin` as a Babylon `IGLTFLoaderExtension`,
   attaching results into a `WeakMap<GLTFLoader, VRMRuntime>` that a
   top-level `loadVrmAsync(scene, url)` helper drains.
2. Port `VRMHumanoid` (raw + normalized rigs) on top of the
   `IVrmNode` abstraction.
3. Port `VRMMeta` (data-only).

The integration test harness should be extended with a fixture VRM
file before the loader port, so each subsequent feature can assert
against a known-good model in `NullEngine`.
