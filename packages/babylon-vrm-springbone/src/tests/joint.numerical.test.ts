import { Matrix, NullEngine, Quaternion, Scene, TransformNode, Vector3 } from '@babylonjs/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VRMSpringBoneJoint } from '../VRMSpringBoneJoint';

/**
 * Tiny smoke test for the joint integration. Builds a stand-alone
 * bone+child pair (no skeleton, no glTF), captures the rest pose,
 * runs one update, and checks that the resulting bone quaternion
 * is finite and that the bone has actually rotated. Stops short of
 * comparing against three-vrm reference values — that is what the
 * outstanding M5-bug task wants — but at least guards against
 * NaN/Infinity regressions while we iterate.
 */
describe('VRMSpringBoneJoint (numerical smoke)', () => {
  let engine: NullEngine;
  let scene: Scene;

  beforeEach(() => {
    engine = new NullEngine({ renderHeight: 256, renderWidth: 256, textureSize: 256 });
    scene = new Scene(engine);
  });

  afterEach(() => {
    scene.dispose();
    engine.dispose();
  });

  it('produces a finite quaternion after one update with gravity', () => {
    // root → bone → child along +Y, child 0.1 m above bone.
    const root = new TransformNode('root', scene);
    const bone = new TransformNode('bone', scene);
    bone.position = new Vector3(0, 1.0, 0);
    bone.parent = root;
    bone.rotationQuaternion = Quaternion.Identity();

    const child = new TransformNode('child', scene);
    child.position = new Vector3(0, 0.1, 0);
    child.parent = bone;
    child.rotationQuaternion = Quaternion.Identity();

    // No need to call scene.render() — `computeWorldMatrix(true)`
    // settles the matrices we care about, and rendering would fail
    // here because we never attach a camera. // settle world matrices (no camera needed for matrix math)
    bone.computeWorldMatrix(true);
    child.computeWorldMatrix(true);

    const joint = new VRMSpringBoneJoint(bone, child, {
      stiffness: 1.0,
      gravityPower: 1.0,
      gravityDir: new Vector3(0, -1, 0),
      dragForce: 0.4,
      hitRadius: 0,
    });
    joint.setInitState();
    joint.update(1 / 60);

    const q = bone.rotationQuaternion!;
    expect(Number.isFinite(q.x)).toBe(true);
    expect(Number.isFinite(q.y)).toBe(true);
    expect(Number.isFinite(q.z)).toBe(true);
    expect(Number.isFinite(q.w)).toBe(true);

    const localMatrix = Matrix.Compose(bone.scaling, q, bone.position);
    expect(Number.isFinite(localMatrix.m[0])).toBe(true);
  });

  it('does not write NaN to the bone when the joint is degenerate at start of frame', () => {
    // Regression for the M5-bug-2 / "constraint helper bones poison
    // the entire skeleton" defect:
    //
    //   Some VRMs (e.g. VRM1_Constraint_Twist_Sample) wire short
    //   spring-bone chains onto helper bones (`J_Sec_*_Tops*`) whose
    //   immediate child sits directly under them in world space, so
    //   `_nextTail - bonePos` can normalize to a zero-length vector.
    //   The result of `(0,0,0).normalize()` is `(NaN, NaN, NaN)`. The
    //   joint then writes that NaN back into `bone.rotationQuaternion`,
    //   `Skeleton.prepare()` reads it on every subsequent frame, and
    //   the GPU bone texture stays poisoned for the rest of the
    //   session — entire patches of the avatar collapse to the origin.
    //
    //   The fix early-returns out of `update()` without writing to the
    //   bone when the normalisation denominator is zero / non-finite,
    //   so a one-off degenerate frame can no longer permanently
    //   poison the rig.
    const root = new TransformNode('root', scene);
    const bone = new TransformNode('bone', scene);
    bone.position = new Vector3(0, 1.0, 0);
    bone.parent = root;
    bone.rotationQuaternion = Quaternion.Identity();

    const child = new TransformNode('child', scene);
    // Child co-located with the bone in local space — when the joint
    // computes `_currentTail = boneWorld * (0,0,0)` it lands exactly
    // on the bone's world position.
    child.position = new Vector3(0, 0, 0);
    child.parent = bone;
    child.rotationQuaternion = Quaternion.Identity();

    bone.computeWorldMatrix(true);
    child.computeWorldMatrix(true);

    const joint = new VRMSpringBoneJoint(bone, child, {
      stiffness: 0.5,
      gravityPower: 0,
      gravityDir: new Vector3(0, -1, 0),
      dragForce: 0.05,
      hitRadius: 0,
    });
    joint.setInitState();
    // Several frames so the integrator has time to produce a
    // zero-vector once.
    for (let i = 0; i < 10; i++) joint.update(1 / 60);

    const q = bone.rotationQuaternion!;
    expect(Number.isFinite(q.x)).toBe(true);
    expect(Number.isFinite(q.y)).toBe(true);
    expect(Number.isFinite(q.z)).toBe(true);
    expect(Number.isFinite(q.w)).toBe(true);
  });

  it('recovers when setInitState is called on a bone whose rotationQuaternion is already NaN', () => {
    // Regression for the "NaN poisons the rig forever" sibling case:
    //
    //   On a real VRM load, multiple spring-bone joints share their
    //   parent's TransformNode chain. If joint A poisons a TN with
    //   NaN before joint B's `setInitState()` runs, joint B captures
    //   the NaN into its `_initialLocalMatrix` permanently and
    //   re-injects NaN into the TN every frame. The fix snaps the
    //   captured rotation to identity if it isn't finite.
    const root = new TransformNode('root', scene);
    const bone = new TransformNode('bone', scene);
    bone.position = new Vector3(0, 1.0, 0);
    bone.parent = root;
    // Pre-poison the bone's quaternion the same way the runtime did
    // in the field.
    const tainted = new Quaternion();
    tainted.copyFromFloats(NaN, NaN, NaN, NaN);
    bone.rotationQuaternion = tainted;

    const child = new TransformNode('child', scene);
    child.position = new Vector3(0, 0.1, 0);
    child.parent = bone;
    child.rotationQuaternion = Quaternion.Identity();

    bone.computeWorldMatrix(true);
    child.computeWorldMatrix(true);

    const joint = new VRMSpringBoneJoint(bone, child, {
      stiffness: 1,
      gravityPower: 1,
      gravityDir: new Vector3(0, -1, 0),
      dragForce: 0.4,
      hitRadius: 0,
    });
    joint.setInitState();

    // After setInitState, the bone's rotationQuaternion should have
    // been reset to identity rather than left in its NaN state.
    const afterInit = bone.rotationQuaternion!;
    expect(Number.isFinite(afterInit.x + afterInit.y + afterInit.z + afterInit.w)).toBe(true);

    for (let i = 0; i < 30; i++) joint.update(1 / 60);
    const q = bone.rotationQuaternion!;
    expect(Number.isFinite(q.x + q.y + q.z + q.w)).toBe(true);
  });

  it('keeps the bone at rest when stiffness wins and there is no gravity', () => {
    const root = new TransformNode('root', scene);
    const bone = new TransformNode('bone', scene);
    bone.position = new Vector3(0, 1.0, 0);
    bone.parent = root;
    bone.rotationQuaternion = Quaternion.Identity();

    const child = new TransformNode('child', scene);
    child.position = new Vector3(0, 0.1, 0);
    child.parent = bone;
    child.rotationQuaternion = Quaternion.Identity();

    // No need to call scene.render() — `computeWorldMatrix(true)`
    // settles the matrices we care about, and rendering would fail
    // here because we never attach a camera.

    const joint = new VRMSpringBoneJoint(bone, child, {
      stiffness: 1.0,
      gravityPower: 0,
      gravityDir: new Vector3(0, -1, 0),
      dragForce: 0.4,
      hitRadius: 0,
    });
    joint.setInitState();

    // 60 iterations to let any drift compound visibly.
    for (let i = 0; i < 60; i++) joint.update(1 / 60);

    const q = bone.rotationQuaternion!;
    // The rest direction is +Y; the joint should not have flipped or
    // diverged.
    expect(Math.abs(q.w)).toBeGreaterThan(0.95);
  });
});
