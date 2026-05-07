import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import '@babylonjs/loaders/glTF/2.0';
import { loadVrmAsync } from '../loadVrmAsync';
import { createTestScene } from './createTestScene';

const FIXTURE_VRM = resolve(__dirname, '../../../three-vrm-animation/examples/models/VRM1_Constraint_Twist_Sample.vrm');

let fixtureBuffer: ArrayBuffer | null = null;

function readFixture(): ArrayBuffer {
  if (fixtureBuffer == null) {
    const buf = readFileSync(FIXTURE_VRM);
    // Slice to get a clean ArrayBuffer (Node returns a Buffer view).
    fixtureBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  }
  return fixtureBuffer;
}

describe('loadVrmAsync (integration with NullEngine)', () => {
  let env: ReturnType<typeof createTestScene>;

  beforeAll(() => {
    // Touch the fixture eagerly so a missing-file error surfaces with a
    // clear message rather than masquerading as a Babylon load failure.
    expect(() => readFixture()).not.toThrow();
  });

  beforeEach(() => {
    env = createTestScene();
  });

  afterEach(() => {
    env.scene.dispose();
    env.engine.dispose();
  });

  it('loads VRM1_Constraint_Twist_Sample and exposes meta + humanoid', async () => {
    const buf = readFixture();
    const view = new Uint8Array(buf);

    const vrm = await loadVrmAsync(env.scene, view, { pluginExtension: '.glb' });

    expect(vrm).toBeDefined();
    expect(vrm.meshes.length).toBeGreaterThan(0);

    expect(vrm.meta).not.toBeNull();
    expect(vrm.meta?.metaVersion).toBe('1');

    expect(vrm.humanoid).not.toBeNull();
    const head = vrm.humanoid?.getRawBoneNode('head');
    expect(head).toBeDefined();
    expect(head).not.toBeNull();

    const hips = vrm.humanoid?.getNormalizedBoneNode('hips');
    expect(hips).toBeDefined();
    expect(hips).not.toBeNull();
  }, 30_000);
});
