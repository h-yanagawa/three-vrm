import { Bone, Matrix, Quaternion, Skeleton, TransformNode, Vector3 } from '@babylonjs/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestScene } from './createTestScene';
import './matchers/toBeCloseToQuaternion';

/**
 * Plan risk #3 sanity check: confirm Babylon's `bone.linkTransformNode`
 * synchronizes Bone ← TransformNode (writes on the TransformNode flow
 * into the Bone), so that mutating `transformNode.rotationQuaternion`
 * is the canonical way to drive a humanoid bone after the glTF loader
 * has linked them.
 *
 * If this contract were ever inverted, our spring bone / constraint /
 * animation ports would silently get clobbered every frame.
 */
describe('Bone <- TransformNode sync', () => {
  let scene: ReturnType<typeof createTestScene>;

  beforeEach(() => {
    scene = createTestScene();
  });

  afterEach(() => {
    scene.scene.dispose();
    scene.engine.dispose();
  });

  it('copies rotation from a linked TransformNode into the Bone on prepare()', () => {
    const skeleton = new Skeleton('skel', 'skel-id', scene.scene);
    const bone = new Bone('bone', skeleton, null, Matrix.Identity());

    const node = new TransformNode('driver', scene.scene);
    bone.linkTransformNode(node);

    const target = Quaternion.RotationAxis(Vector3.Up(), Math.PI / 4);
    node.rotationQuaternion = target.clone();

    // `Skeleton.prepare` is what propagates linked TransformNode TRS into
    // the Bone (see @babylonjs/core/Bones/skeleton.ts ~prepare()).
    // In real rendering it's invoked per-mesh; here we call it directly.
    skeleton.prepare(true);

    const boneQuat = bone.rotationQuaternion;
    expect(boneQuat).toBeCloseToQuaternion(target);
  });

  it('preserves the TransformNode write across multiple frames', () => {
    const skeleton = new Skeleton('skel', 'skel-id', scene.scene);
    const bone = new Bone('bone', skeleton, null, Matrix.Identity());

    const node = new TransformNode('driver', scene.scene);
    bone.linkTransformNode(node);

    const target = Quaternion.RotationAxis(new Vector3(1, 0, 0), Math.PI / 3);
    node.rotationQuaternion = target.clone();

    scene.scene.render();
    scene.scene.render();
    scene.scene.render();

    expect(node.rotationQuaternion).toBeCloseToQuaternion(target);
  });
});
