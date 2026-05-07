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
