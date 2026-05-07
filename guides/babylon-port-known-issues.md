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
