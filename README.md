# `@h-yanagawa/babylon-vrm`

A **[Babylon.js](https://www.babylonjs.com/) port of
[`@pixiv/three-vrm`](https://github.com/pixiv/three-vrm)** — use
[VRM](https://vrm.dev/) avatars on Babylon.js.

This is a fork of pixiv's `@pixiv/three-vrm`, branched from
**[`v3.5.2`](https://github.com/pixiv/three-vrm/releases/tag/v3.5.2)**
(three.js r180). The Three.js implementation was ported
package-by-package to Babylon.js while keeping the same VRM feature
coverage (humanoid, expressions, lookAt, first-person, `.vrma`
animation, node constraints, spring bones, and MToon materials). The
eight engine-agnostic `@pixiv/types-*` glTF schema packages are reused
unchanged.

> **License & attribution.** This project inherits its license from
> `@pixiv/three-vrm`: **MIT**. The original copyright of pixiv Inc. is
> retained in [`LICENSE`](LICENSE); the Babylon.js port adds its own
> copyright line alongside it. See [License](#license) below.

## Packages

| Package | Role |
|---|---|
| `@h-yanagawa/babylon-vrm` | **Umbrella** — re-exports every sub-package and a one-stop `loadVrmAsync`. Start here. |
| `@h-yanagawa/babylon-vrm-core` | Loader plugin, humanoid, expressions, lookAt, first-person, meta |
| `@h-yanagawa/babylon-vrm-animation` | `.vrma` (VRMC_vrm_animation) clip loading + playback |
| `@h-yanagawa/babylon-vrm-node-constraint` | Aim / rotation / roll constraints |
| `@h-yanagawa/babylon-vrm-springbone` | Spring-bone (hair / skirt) dynamics |
| `@h-yanagawa/babylon-vrm-materials-mtoon` | MToon toon material |
| `@h-yanagawa/babylon-vrm-materials-hdr-emissive-multiplier` | HDR emissive multiplier |
| `@h-yanagawa/babylon-vrm-materials-v0compat` | VRM 0.x → 1.0 material compatibility |

Most apps only ever import from the umbrella `@h-yanagawa/babylon-vrm`.

## Install

These packages are **not published to npm**. Consume them from this
Git repository.

Because this is a pnpm workspace (the umbrella depends on its
sub-packages via `workspace:*`), the reliable way to use it is to
clone and build, then reference the built packages from your app:

```sh
git clone https://github.com/h-yanagawa/babylon-vrm.git
cd babylon-vrm
pnpm install
pnpm build        # emits each package's lib/ + types/
```

Then point your app at the workspace package, e.g. with a file/link
dependency in your app's `package.json`:

```jsonc
{
  "dependencies": {
    "@h-yanagawa/babylon-vrm": "link:../babylon-vrm/packages/babylon-vrm",
    "@babylonjs/core": "^8.0.0",
    "@babylonjs/loaders": "^8.0.0"
  }
}
```

Alternatively, each package builds a self-contained ESM bundle (deps
inlined) at `packages/babylon-vrm/lib/babylon-vrm.module.js`, which
you can import directly or copy into your app.

`@babylonjs/core` and `@babylonjs/loaders` are peer dependencies
(`^8.0.0 || ^9.0.0`) — install them in your app.

## How to Use

### Load and display a VRM

`loadVrmAsync` registers every VRM glTF loader extension this fork
ships, loads the file through Babylon's glTF loader, and returns a
`BabylonVRM`. Call `vrm.update(delta)` each frame to drive
expressions, lookAt, and material animation.

```ts
import { Engine, Scene, ArcRotateCamera, HemisphericLight, Vector3 } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0';
import { loadVrmAsync } from '@h-yanagawa/babylon-vrm';

const canvas = document.getElementById('renderCanvas') as HTMLCanvasElement;
const engine = new Engine(canvas, true);
const scene = new Scene(engine);

// VRM is authored right-handed; loadVrmAsync forces
// scene.useRightHandedSystem = true by default.
new ArcRotateCamera('cam', -Math.PI / 2, Math.PI / 2.2, 3, new Vector3(0, 1, 0), scene);
new HemisphericLight('light', new Vector3(0, 1, 0), scene);

const vrm = await loadVrmAsync(scene, '/models/avatar.vrm');

scene.onBeforeRenderObservable.add(() => {
  const dt = engine.getDeltaTime() / 1000;
  vrm.update(dt); // expressions, lookAt, MToon UV animation
});

engine.runRenderLoop(() => scene.render());
```

`loadVrmAsync(scene, source, options?)` accepts a URL string, a
`File`, or an `ArrayBufferView` as `source`.

### Spring bones and node constraints

Spring bones (hair, skirts) and node constraints (aim / rotation /
roll) build their managers during the load. Capture them **before**
calling `loadVrmAsync`, then tick them every frame:

```ts
import { loadVrmAsync } from '@h-yanagawa/babylon-vrm';
import { beforeLoadVrmCaptureSpringBones } from '@h-yanagawa/babylon-vrm-springbone';
import { beforeLoadVrmCaptureNodeConstraints } from '@h-yanagawa/babylon-vrm-node-constraint';

const constraintCapture = beforeLoadVrmCaptureNodeConstraints();
const springBoneCapture = beforeLoadVrmCaptureSpringBones();

const vrm = await loadVrmAsync(scene, '/models/avatar.vrm');

const nodeConstraintManager = constraintCapture.getManager();
constraintCapture.dispose();
const springBoneManager = springBoneCapture.getManager();
springBoneCapture.dispose();

scene.onBeforeRenderObservable.add(() => {
  const dt = engine.getDeltaTime() / 1000;
  vrm.update(dt);
  nodeConstraintManager?.update();
  springBoneManager?.update(dt);
});
```

### Play a `.vrma` animation

```ts
import { createVRMAnimationGroup, loadVrmAnimationAsync } from '@h-yanagawa/babylon-vrm-animation';

const clips = await loadVrmAnimationAsync(scene, '/models/dance.vrma');
if (clips.length > 0) {
  const handle = createVRMAnimationGroup(clips[0], vrm, scene, { name: 'vrma' });
  handle.group.play(true); // loop
}
```

`createVRMAnimationGroup` retargets the clip's humanoid tracks onto
the loaded `vrm` and returns a Babylon `AnimationGroup` wrapped in a
handle, so you drive playback with the standard `play()` / `stop()` /
`pause()` API.

## Examples

A side-by-side comparison harness (three.js + `@pixiv/three-vrm` on
the left, this Babylon port on the right) lives under the core
package's `examples/`:

```sh
cd packages/babylon-vrm-core
pnpm dev:examples          # vite dev server on http://localhost:8765
# open http://localhost:8765/compare.html
```

The sidebar lets you swap the VRM / `.vrma` fixtures and toggle debug
views (wireframe, bone overlay, unlit, normal debug, …) on both
renderers at once.

## Guides

Porting notes, the milestone map, and known issues are under
[`guides/`](guides/):

- [`babylon-port-walkthrough.md`](guides/babylon-port-walkthrough.md) —
  what landed at each milestone (M0–M9) and how.
- [`babylon-port-known-issues.md`](guides/babylon-port-known-issues.md) —
  resolved port-time defects and the math conventions that caused them.
- [`spring-bones-on-scaled-models.md`](guides/spring-bones-on-scaled-models.md)

## Development

This is a pnpm + lerna monorepo.

```sh
pnpm install
pnpm build      # lerna run build across all packages
pnpm test       # vitest run
pnpm lint
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for more.

## Relationship to `@pixiv/three-vrm`

This fork branched from `@pixiv/three-vrm` **v3.5.2** (three.js r180)
and uses that release as its reference implementation. The original
Three.js packages have been removed from this tree
(`three-vrm-springbone` is temporarily kept only as a parity-test
reference); where the comparison examples still need the Three.js side,
they pull `@pixiv/three-vrm@3.5.2` from npm. For the original project,
documentation, and Three.js usage, see
[pixiv/three-vrm](https://github.com/pixiv/three-vrm).

## License

[MIT](LICENSE) — inherited from `@pixiv/three-vrm`.

```
Copyright (c) 2019-2026 pixiv Inc.
Copyright (c) 2026 Hikari YANAGAWA (Babylon.js port)
```
