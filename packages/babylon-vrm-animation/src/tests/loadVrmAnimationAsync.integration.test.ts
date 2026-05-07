import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FreeCamera, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0';
import { loadVrmAnimationAsync } from '../loadVrmAnimationAsync';

const FIXTURE_VRMA = resolve(__dirname, '../../../three-vrm-animation/examples/models/test.vrma');

let fixtureBuffer: ArrayBuffer | null = null;
function readFixture(): ArrayBuffer {
  if (fixtureBuffer == null) {
    const buf = readFileSync(FIXTURE_VRMA);
    fixtureBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  }
  return fixtureBuffer;
}

describe('loadVrmAnimationAsync (integration)', () => {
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

  it('parses test.vrma and exposes humanoid rotation tracks', async () => {
    const buf = readFixture();
    const view = new Uint8Array(buf);

    const animations = await loadVrmAnimationAsync(scene, view, { pluginExtension: '.glb' });

    expect(Array.isArray(animations)).toBe(true);
    expect(animations.length).toBeGreaterThan(0);

    const a = animations[0];
    expect(a.duration).toBeGreaterThan(0);
    // The fixture is a humanoid pose animation, so it must contain at
    // least one bone rotation track.
    expect(a.humanoidTracks.rotation.size).toBeGreaterThan(0);

    // Spot-check that hips has a translation track (humanoid spec
    // permits translation only on hips, and the fixture authors a
    // walking pose).
    if (a.humanoidTracks.translation.has('hips')) {
      const hipsTrack = a.humanoidTracks.translation.get('hips')!;
      expect(hipsTrack.times.length).toBeGreaterThan(0);
      expect(hipsTrack.values.length).toBe(hipsTrack.times.length * 3);
    }

    // Each rotation track must have 4 components per keyframe.
    for (const [, track] of a.humanoidTracks.rotation) {
      expect(track.values.length).toBe(track.times.length * 4);
    }
  }, 30_000);
});
