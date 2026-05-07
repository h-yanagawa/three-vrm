import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FreeCamera, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0';
import { loadVrmAsync } from '@h-yanagawa/babylon-vrm-core';
import { beforeLoadVrmCaptureNodeConstraints } from '../installVrmNodeConstraints';

const FIXTURE_VRM = resolve(__dirname, '../../../three-vrm-animation/examples/models/VRM1_Constraint_Twist_Sample.vrm');

let fixtureBuffer: ArrayBuffer | null = null;
function readFixture(): ArrayBuffer {
  if (fixtureBuffer == null) {
    const buf = readFileSync(FIXTURE_VRM);
    fixtureBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  }
  return fixtureBuffer;
}

describe('VRMC_node_constraint (integration)', () => {
  let engine: NullEngine;
  let scene: Scene;

  beforeAll(() => {
    expect(() => readFixture()).not.toThrow();
  });

  beforeEach(() => {
    engine = new NullEngine({ renderHeight: 256, renderWidth: 256, textureSize: 256 });
    scene = new Scene(engine);
    new FreeCamera('test-cam', new Vector3(0, 0, -5), scene);
  });

  afterEach(() => {
    scene.dispose();
    engine.dispose();
  });

  it('builds a populated VRMNodeConstraintManager from VRM1_Constraint_Twist_Sample', async () => {
    const buf = readFixture();
    const view = new Uint8Array(buf);

    const capture = beforeLoadVrmCaptureNodeConstraints();
    try {
      const vrm = await loadVrmAsync(scene, view, { pluginExtension: '.glb' });
      expect(vrm).toBeDefined();

      const manager = capture.getManager();
      expect(manager).not.toBeNull();
      expect(manager!.constraints.size).toBeGreaterThan(0);

      // Running update() should not throw and should not change the
      // size of the constraint set.
      manager!.update();
      expect(manager!.constraints.size).toBeGreaterThan(0);
    } finally {
      capture.dispose();
    }
  }, 30_000);
});
