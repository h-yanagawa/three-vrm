import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FreeCamera, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0';
import { loadVrmAsync, registerAllVRMLoaderExtensions } from '../index';

const FIXTURE_VRM = resolve(__dirname, '../../../three-vrm-animation/examples/models/VRM1_Constraint_Twist_Sample.vrm');

let fixtureBuffer: ArrayBuffer | null = null;
function readFixture(): ArrayBuffer {
  if (fixtureBuffer == null) {
    const buf = readFileSync(FIXTURE_VRM);
    fixtureBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  }
  return fixtureBuffer;
}

describe('@h-yanagawa/babylon-vrm umbrella (integration)', () => {
  let engine: NullEngine;
  let scene: Scene;

  beforeAll(() => {
    expect(() => readFixture()).not.toThrow();
    registerAllVRMLoaderExtensions();
  });

  beforeEach(() => {
    engine = new NullEngine({ renderHeight: 256, renderWidth: 256, textureSize: 256 });
    scene = new Scene(engine);
    new FreeCamera('cam', new Vector3(0, 0, -5), scene);
  });

  afterEach(() => {
    scene.dispose();
    engine.dispose();
  });

  it('loads a VRM 1.0 file end-to-end after a single register call', async () => {
    const view = new Uint8Array(readFixture());
    const vrm = await loadVrmAsync(scene, view, { pluginExtension: '.glb' });

    expect(vrm).toBeDefined();
    expect(vrm.meta?.metaVersion).toBe('1');
    expect(vrm.humanoid).not.toBeNull();
    expect(vrm.expressionManager).not.toBeNull();
    expect(vrm.lookAt).not.toBeNull();
    expect(vrm.firstPerson).not.toBeNull();
  }, 30_000);
});
