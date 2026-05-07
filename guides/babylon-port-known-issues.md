# Babylon VRM Port — Known Issues (sprint backlog)

A running list of port-time defects and incomplete implementations
that have been deliberately landed in `partial` state so other
milestones can keep moving. Each entry is structured for direct
pickup later.

## M5-bug — VRMSpringBoneJoint Verlet drifts vs three-vrm reference

### Status

⚠️ Reproducible. Stand-alone joint smoke tests pass (no NaN, stable
at rest), but per-frame `manager.update(dt)` against a real VRM
(`VRM1_Constraint_Twist_Sample.vrm`) makes the avatar's hair / shirt
/ shorts vertices visibly explode after a few frames. The compare
demo therefore loads the manager but does **not** call `update()`
on the Babylon side. Search for `// re-enable once stable` in
`packages/babylon-vrm-core/examples/babylon-side.html`.

### Already verified

- `loadVrmAsync` defaults to `scene.useRightHandedSystem = true`,
  so the right-hand fix from M4 is in effect.
- Quaternion-multiply ordering is consistent with M2/M4 (premultiply
  in three.js → `b.multiplyToRef(a, a)` in Babylon, audited).
- `Matrix.invertToRef` was using the same matrix as src and dst,
  which can stall on Babylon's identity-fast-path. Now uses
  separate scratches (`_matWorldInitial` + `_matInitialLocalInv`).
- The `nextTail → rest-local` step uses
  `Vector3.TransformCoordinatesToRef` (full affine) instead of
  `TransformNormalToRef` (direction only), matching three-vrm's
  `applyMatrix4`.
- `VRMSpringBoneCollider.updateColliderMatrix()` does
  `world * Translation(offset)` (i.e. `world.multiplyToRef(T(o), …)`).
- `Vector3.TransformNormalToRef` doesn't normalize like three's
  `transformDirection`. We `normalize()` once after stacking both
  transforms; verify there isn't a missed re-normalize in the inner
  loop.
- `joint.numerical.test.ts` passes (one-step finite output, 60-step
  near-rest stability with stiffness=1, gravity=0, no colliders).

### Suspect list (in rough order)

1. **Center-node inverse caching**. three-vrm wraps the center
   node's `matrixWorld.elements` in a Proxy that flips a dirty bit
   on any element write, then lazily computes the inverse once per
   frame. The Babylon port recomputes the inverse on every
   `_toCenterSpace` call. If the underlying world matrix isn't
   stable across all updates within a tick (Babylon's
   `computeWorldMatrix(true)` triggers re-evaluation everywhere it
   touches), the inverse used for "world ← center" and
   "center ← world" can be inconsistent across the same frame.
2. **Multi-joint dependency sort + ancestor refresh**. The current
   manager recomputes each joint's parent world matrix per call
   (`parent.computeWorldMatrix(true)` inside the joint), but does
   not perform the equivalent of three-vrm's
   `traverseChildrenUntilConditionMet` ancestor-refresh sweep. If a
   chain of three joints is updated in order A→B→C and B's bone is
   a child of A's bone, the world matrix B reads after A writes
   should already be current — but if any non-spring TransformNode
   is between them the world matrix may not have been recomputed
   yet on the Babylon side.
3. **Collider integration with multiple groups**. Visual artefacts
   start at the collider-rich regions (hips/torso) suggesting the
   collide-then-renormalize sequence is reading a stale collider
   matrix or pushing the tail through itself. Try disabling
   colliders entirely as a bisection step.
4. **`Bone ↔ TransformNode` writeback timing**. Spring bones run
   *after* `vrm.update(dt)` in the demo, but the bones we drive are
   typically not humanoid bones — verify they aren't linked to a
   skeleton bone whose `Skeleton.prepare()` immediately overwrites
   our `rotationQuaternion`. (M0 confirmed Bone reads from
   TransformNode, not the reverse, so this is unlikely but cheap to
   sanity-check.)
5. **rotationQuaternion clone vs reuse**. The current code does
   `this.bone.rotationQuaternion = _quatTmp.clone()` every frame.
   Instead, mutate the existing quaternion via `.copyFrom(_quatTmp)`
   to avoid allocating + to ensure the linked Bone observes the same
   reference (some Babylon code paths cache by identity).

### How to drive the next iteration

The most useful diagnostic is a **frame-level numerical comparison**
against three-vrm:

1. Build a fixture in vitest using the same `bone.position` /
   `bone.quaternion` / `child.position` values for both engines.
2. Call `joint.setInitState()` on both, then `joint.update(1/60)`
   N times.
3. Diff `_currentTail`, `bone.rotationQuaternion` after each step.
4. The first divergent step is the bug site.

The stand-alone smoke test in
`packages/babylon-vrm-springbone/src/tests/joint.numerical.test.ts`
is a starting scaffold for this — extend it to drive an
`VRMSpringBoneJoint` from `@pixiv/three-vrm-springbone` in the same
test process, share a deterministic random sequence of poses, and
compare epsilon-close.

### Owner

— (track in commit messages tagged `fix(springbone)`)
