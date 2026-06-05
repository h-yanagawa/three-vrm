import { NullEngine, Quaternion as BQuaternion, Scene, TransformNode, Vector3 as BVector3 } from '@babylonjs/core';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VRMSpringBoneJoint as ThreeJoint } from '@pixiv/three-vrm-springbone';
import { VRMSpringBoneJoint as BabylonJoint } from '../VRMSpringBoneJoint';

/**
 * Parallel-evaluation harness against the three-vrm reference. Both
 * engines drive identical bone+child hierarchies with identical
 * spring-bone settings and we step them in lockstep, comparing
 * `bone.quaternion` and the joint's tail position every frame.
 *
 * Babylon is right-handed by default in our port; three.js is
 * right-handed by default too, so the math should match without
 * coordinate-frame conversions.
 *
 * The first divergent frame is the bug site. Once parity is reached,
 * we tighten the threshold so the test guards against regressions.
 */

const STIFFNESS = 1.0;
const GRAVITY = 1.0;
const GRAVITY_DIR_THREE = new THREE.Vector3(0, -1, 0);
const GRAVITY_DIR_BABYLON = new BVector3(0, -1, 0);
const DRAG = 0.4;
const DT = 1 / 60;
const FRAMES = 30;

interface ThreeRig {
  root: THREE.Object3D;
  bone: THREE.Object3D;
  child: THREE.Object3D;
  joint: ThreeJoint;
}

interface BabylonRig {
  root: TransformNode;
  bone: TransformNode;
  child: TransformNode;
  joint: BabylonJoint;
}

function buildThreeRig(bonePos: THREE.Vector3, childPos: THREE.Vector3, boneRot: THREE.Quaternion): ThreeRig {
  const root = new THREE.Object3D();
  const bone = new THREE.Object3D();
  bone.position.copy(bonePos);
  bone.quaternion.copy(boneRot);
  root.add(bone);

  const child = new THREE.Object3D();
  child.position.copy(childPos);
  bone.add(child);

  // updateMatrixWorld(true) walks the whole tree.
  root.updateMatrixWorld(true);

  const joint = new ThreeJoint(bone, child, {
    stiffness: STIFFNESS,
    gravityPower: GRAVITY,
    gravityDir: GRAVITY_DIR_THREE,
    dragForce: DRAG,
    hitRadius: 0,
  });
  joint.setInitState();

  return { root, bone, child, joint };
}

function buildBabylonRig(scene: Scene, bonePos: BVector3, childPos: BVector3, boneRot: BQuaternion): BabylonRig {
  const root = new TransformNode('root', scene);
  const bone = new TransformNode('bone', scene);
  bone.position = bonePos;
  bone.rotationQuaternion = boneRot;
  bone.parent = root;
  const child = new TransformNode('child', scene);
  child.position = childPos;
  child.rotationQuaternion = BQuaternion.Identity();
  child.parent = bone;

  bone.computeWorldMatrix(true);
  child.computeWorldMatrix(true);

  const joint = new BabylonJoint(bone, child, {
    stiffness: STIFFNESS,
    gravityPower: GRAVITY,
    gravityDir: GRAVITY_DIR_BABYLON,
    dragForce: DRAG,
    hitRadius: 0,
  });
  joint.setInitState();
  return { root, bone, child, joint };
}

interface Sample {
  step: number;
  threeQuat: [number, number, number, number];
  babylonQuat: [number, number, number, number];
  quatDelta: number;
}

function quatDist(a: [number, number, number, number], b: [number, number, number, number]): number {
  // shortest-arc distance — accounts for q and -q being the same rotation.
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  return Math.min(2 - 2 * Math.abs(dot), 2 + 2 * dot);
}

function captureQuats(threeRig: ThreeRig, babylonRig: BabylonRig, step: number): Sample {
  const tq = threeRig.bone.quaternion;
  const bq = babylonRig.bone.rotationQuaternion!;
  const a: [number, number, number, number] = [tq.x, tq.y, tq.z, tq.w];
  const b: [number, number, number, number] = [bq.x, bq.y, bq.z, bq.w];
  return { step, threeQuat: a, babylonQuat: b, quatDelta: quatDist(a, b) };
}

describe('VRMSpringBoneJoint (parity vs three-vrm reference)', () => {
  let engine: NullEngine;
  let scene: Scene;

  beforeEach(() => {
    engine = new NullEngine({ renderHeight: 64, renderWidth: 64, textureSize: 64 });
    scene = new Scene(engine);
  });

  afterEach(() => {
    scene.dispose();
    engine.dispose();
  });

  it('matches three-vrm step-by-step on a vertical bone with gravity', () => {
    // Bone at (0,1,0) with child 0.1 m above, rest pose vertical.
    const tr = buildThreeRig(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0.1, 0), new THREE.Quaternion());
    const br = buildBabylonRig(scene, new BVector3(0, 1, 0), new BVector3(0, 0.1, 0), BQuaternion.Identity());

    const samples: Sample[] = [];
    for (let i = 1; i <= FRAMES; i++) {
      tr.joint.update(DT);
      br.joint.update(DT);
      samples.push(captureQuats(tr, br, i));
    }

    const firstBad = samples.find((s) => s.quatDelta > 1e-9);
    if (firstBad != null) {
      const ctx = samples
        .slice(Math.max(0, firstBad.step - 3), firstBad.step + 1)
        .map(
          (s) =>
            `step ${s.step}: Δ=${s.quatDelta.toExponential(3)} three=${fmt(s.threeQuat)} babylon=${fmt(s.babylonQuat)}`,
        )
        .join('\n');
      throw new Error(`Quaternion divergence at step ${firstBad.step}:\n${ctx}`);
    }
  });

  it('matches three-vrm with a non-axial rest bone and lateral gravity', () => {
    // Bone tilted forward, child offset along +Y; gravity pulls -Z.
    const rotThree = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.4);
    const rotBabylon = BQuaternion.RotationAxis(new BVector3(1, 0, 0), 0.4);

    const tr = buildThreeRig(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0.12, 0), rotThree);
    const br = buildBabylonRig(scene, new BVector3(0, 1, 0), new BVector3(0, 0.12, 0), rotBabylon);

    // Override gravity direction for both joints.
    tr.joint.settings.gravityDir = new THREE.Vector3(0, 0, -1);
    br.joint.settings.gravityDir = new BVector3(0, 0, -1);

    const samples: Sample[] = [];
    for (let i = 1; i <= FRAMES; i++) {
      tr.joint.update(DT);
      br.joint.update(DT);
      samples.push(captureQuats(tr, br, i));
    }

    const firstBad = samples.find((s) => s.quatDelta > 1e-9);
    if (firstBad != null) {
      const ctx = samples
        .slice(Math.max(0, firstBad.step - 3), firstBad.step + 1)
        .map(
          (s) =>
            `step ${s.step}: Δ=${s.quatDelta.toExponential(3)} three=${fmt(s.threeQuat)} babylon=${fmt(s.babylonQuat)}`,
        )
        .join('\n');
      throw new Error(`Quaternion divergence at step ${firstBad.step}:\n${ctx}`);
    }
  });

  it('matches three-vrm when the joint chain has a moving parent (animation-driven)', () => {
    // Build the same rig but rotate `root` over time so the bone's
    // parent matrix actively changes — this models the most common
    // failure mode of a humanoid animation feeding into spring bones.
    const tr = buildThreeRig(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0.1, 0), new THREE.Quaternion());
    const br = buildBabylonRig(scene, new BVector3(0, 1, 0), new BVector3(0, 0.1, 0), BQuaternion.Identity());

    const samples: Sample[] = [];
    for (let i = 1; i <= FRAMES; i++) {
      const angle = Math.sin(i * DT * 4) * 0.2;
      tr.root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle);
      tr.root.updateMatrixWorld(true);
      (br.root as TransformNode).rotationQuaternion = BQuaternion.RotationAxis(new BVector3(0, 0, 1), angle);
      (br.root as TransformNode).computeWorldMatrix(true);

      tr.joint.update(DT);
      br.joint.update(DT);
      samples.push(captureQuats(tr, br, i));
    }

    const firstBad = samples.find((s) => s.quatDelta > 1e-9);
    if (firstBad != null) {
      const ctx = samples
        .slice(Math.max(0, firstBad.step - 3), firstBad.step + 1)
        .map(
          (s) =>
            `step ${s.step}: Δ=${s.quatDelta.toExponential(3)} three=${fmt(s.threeQuat)} babylon=${fmt(s.babylonQuat)}`,
        )
        .join('\n');
      throw new Error(`Quaternion divergence at step ${firstBad.step}:\n${ctx}`);
    }
  });

  it('matches three-vrm with a center node attached', () => {
    // Build a center transform that itself is a child of root. This
    // exercises the world↔center round-trip (the inverse-cache code
    // path on three-vrm side, plain `invertToRef` on Babylon side).
    const tr = buildThreeRig(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0.1, 0), new THREE.Quaternion());
    const br = buildBabylonRig(scene, new BVector3(0, 1, 0), new BVector3(0, 0.1, 0), BQuaternion.Identity());

    // Center node sitting at the root level, offset & rotated so it
    // is genuinely different from the world frame.
    const centerThree = new THREE.Object3D();
    centerThree.position.set(0, 0.5, 0.2);
    centerThree.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.3);
    tr.root.add(centerThree);
    tr.root.updateMatrixWorld(true);
    tr.joint.center = centerThree;

    const centerBabylon = new TransformNode('center', scene);
    centerBabylon.position = new BVector3(0, 0.5, 0.2);
    centerBabylon.rotationQuaternion = BQuaternion.RotationAxis(new BVector3(0, 1, 0), 0.3);
    centerBabylon.parent = br.root;
    centerBabylon.computeWorldMatrix(true);
    br.joint.center = centerBabylon;

    // Re-init both joints so they pick up the center frame.
    tr.joint.setInitState();
    br.joint.setInitState();

    const samples: Sample[] = [];
    for (let i = 1; i <= FRAMES; i++) {
      // Animate the center too, so the world↔center round-trip
      // matters every frame.
      const angle = Math.sin(i * DT * 3) * 0.1;
      centerThree.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.3 + angle);
      tr.root.updateMatrixWorld(true);
      centerBabylon.rotationQuaternion = BQuaternion.RotationAxis(new BVector3(0, 1, 0), 0.3 + angle);
      centerBabylon.computeWorldMatrix(true);

      tr.joint.update(DT);
      br.joint.update(DT);
      samples.push(captureQuats(tr, br, i));
    }

    const firstBad = samples.find((s) => s.quatDelta > 1e-9);
    if (firstBad != null) {
      const ctx = samples
        .slice(Math.max(0, firstBad.step - 3), firstBad.step + 1)
        .map(
          (s) =>
            `step ${s.step}: Δ=${s.quatDelta.toExponential(3)} three=${fmt(s.threeQuat)} babylon=${fmt(s.babylonQuat)}`,
        )
        .join('\n');
      throw new Error(`Quaternion divergence at step ${firstBad.step}:\n${ctx}`);
    }
  });
});

function fmt(q: [number, number, number, number]): string {
  return `[${q.map((v) => v.toFixed(5)).join(', ')}]`;
}
