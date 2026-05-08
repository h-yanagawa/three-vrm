# Babylon VRM Port — Known Issues (sprint backlog)

A running list of port-time defects and incomplete implementations
that have been deliberately landed in `partial` state so other
milestones can keep moving. Each entry is structured for direct
pickup later.

## ~~M5-bug — VRMSpringBoneJoint Verlet drifts vs three-vrm reference~~ (resolved)

### Root cause

`Babylon.Matrix.multiplyToRef` does not match `THREE.Matrix4.multiply`.
Babylon stores matrices in **row-major** order and uses a row-vector
transform convention: `A.multiplyToRef(B, dst)` produces `dst = A * B`
in the row-vector sense, which means **for row vector `v`,
`v * dst = v * A * B`** — i.e., A is applied first, then B. Vector
helpers `Vector3.TransformCoordinatesToRef` / `TransformNormalToRef`
follow the same convention (`out = v * M`).

three.js, by contrast, is column-major / column-vector, so
`A.multiply(B)` produces `A * B` and applying it to column vector
v means "B first, then A".

The `VRMSpringBoneJoint.update` path computed
`worldSpaceInitialMatrixInv = (parentWorld * initialLocalMatrix)^-1`
in three's column-vector convention. The Babylon port mirrored the
three operand order:

```ts
_matParentWorld.multiplyToRef(this._initialLocalMatrix, _matWorldInitial);
```

Under Babylon's row-vector convention, this produces "first apply
parentWorld, then initialLocalMatrix" — the **wrong order**. The
collider's `colliderMatrix = world * Translation(offset)` had the
exact same operand-order inversion.

### Fix

`packages/babylon-vrm-springbone/src/VRMSpringBoneJoint.ts` now does
`this._initialLocalMatrix.multiplyToRef(_matParentWorld, _matWorldInitial)`,
and `colliders/VRMSpringBoneCollider.ts` does
`Translation.multiplyToRef(world, this.colliderMatrix)`.

A new parity harness
(`packages/babylon-vrm-springbone/src/tests/joint.parity.test.ts`)
drives an identical bone+child rig through the three-vrm and
babylon-vrm joints in lockstep across four scenarios (vertical bone,
non-axial rest, animated parent, attached center node) and asserts
quaternion agreement to `1e-9`. The harness is the regression net.

The compare demo
(`packages/babylon-vrm-core/examples/babylon-side.html`) calls
`springBoneManager.update(dt)` again.

### Status: ✅ resolved 2026-05-07

## ~~M5-bug-2 — Spring-bone NaN poisoning destroys whole skin patches~~ (resolved 2026-05-08)

### Symptom

Loading `VRM1_Constraint_Twist_Sample.vrm` on the Babylon side
collapsed roughly half the body geometry to the origin (hips/legs,
upper arms, shirt below the waist). Head, hands, and the upper
torso rendered fine. The avatar's skinning data, inverse bind
matrices, vertex buffers, and node hierarchy all checked out;
the bug only appeared after the first render frame.

### Root cause

`VRMSpringBoneJoint.update()` ran a normalisation
(`(_nextTail - bonePos).normalize()`) whose denominator could hit
zero on certain helper bones — `J_Sec_*_TopsUpperLeg*`,
`J_Sec_*_TopsUpperArm*` — wired into short spring chains on this
fixture. Once a single frame produced `(0,0,0)/0 = NaN`, the
joint wrote the NaN into `bone.rotationQuaternion`. From that
point on:

1. `Skeleton.prepare()` re-read the TN's `rotationQuaternion`
   every frame, propagating NaN into the bone's
   `getFinalMatrix()`.
2. Every other joint sharing the same TransformNode chain
   captured the NaN into its own `_initialLocalMatrix` on its
   first `setInitState()` and re-injected NaN forever after.
3. The GPU bone texture was rebuilt from the poisoned
   `_transformMatrices` array, so any vertex weighted to a
   tainted bone (transitively!) clipped to the origin.

### Fix

`packages/babylon-vrm-springbone/src/VRMSpringBoneJoint.ts`:

- `update()` early-returns when the inner / outer normalisation
  denominator is zero or non-finite — never writes NaN back to
  `bone.rotationQuaternion`.
- `setInitState()` snaps the captured rest rotation to identity if
  the TransformNode it's reading from is already non-finite.

Two regression tests in
`src/tests/joint.numerical.test.ts` cover both cases (degenerate
joint, pre-poisoned TN). 23/23 test files green at 125 tests.

### How we caught it

The compare-demo toolbar (`compare.html?wireframe=1`,
`?colorByBone=1`, `?cpuSkin=1`, `?noConstraint=1`, etc.) bisected
the symptom down to "spring-bone update writing into the bone"
within a few iterations. The decisive step was the `?watchNaN=1`
URL flag that monkey-patches `Quaternion.copyFromFloats` /
`copyFrom` to throw at the first non-finite value — its stack
trace pointed straight at `setFromUnitVectorsToRef → joint.update`.

These toolbar toggles + the `watchNaN` patch are left in place;
they're cheap and the next porting defect is unlikely to be the
last.

## How to recognise the same class of bug elsewhere

The Babylon row-vector / row-major convention only matters for
**Matrix-Matrix multiplication** (`Matrix.multiplyToRef`,
`Matrix.multiply`, `Matrix.multiplyToArray`). Every operand-order
audit needs to:

1. Translate the three.js / math intent into row-vector form (apply
   "first matrix" first, then "second matrix") — the operands
   typically swap from the three.js source.
2. Verify by tracing a point through both matrices: the bone origin,
   a translation column, etc.

Quaternion multiplication (`Quaternion.multiplyToRef`) and vector
transforms (`Vector3.TransformCoordinatesToRef`,
`Vector3.TransformNormalToRef`) match three.js semantics exactly when
the convention is read end-to-end — quaternions are
representation-agnostic, and the vector helpers consume the
row-major matrix in the same row-vector sense as the matrix multiply
does, so reading a value back through a vector helper "just works"
provided the matrix was composed correctly.

The grep that surfaced this bug:

```
grep -rn 'multiplyToRef' packages/babylon-vrm-*/src
```

Re-run it on any future Babylon math added to the port, and audit
each call site against this checklist.
