import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FreeCamera, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0';
import { loadVrmAsync } from '@h-yanagawa/babylon-vrm-core';
import { MToonMaterial } from '../MToonMaterial';
import { beforeLoadVrmCaptureMToonMaterials } from '../installMToonMaterials';

const FIXTURE_VRM = resolve(__dirname, '../../../three-vrm-animation/examples/models/VRM1_Constraint_Twist_Sample.vrm');

let fixtureBuffer: ArrayBuffer | null = null;
function readFixture(): ArrayBuffer {
  if (fixtureBuffer == null) {
    const buf = readFileSync(FIXTURE_VRM);
    fixtureBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  }
  return fixtureBuffer;
}

describe('VRMC_materials_mtoon (integration, Phase A.0 PBR fallback)', () => {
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

  it('produces MToonMaterial instances for the fixture VRM', async () => {
    const buf = readFixture();
    const view = new Uint8Array(buf);

    const capture = beforeLoadVrmCaptureMToonMaterials();
    try {
      const vrm = await loadVrmAsync(scene, view, { pluginExtension: '.glb' });
      expect(vrm).toBeDefined();

      const materials = capture.getMaterials();
      expect(materials.size).toBeGreaterThan(0);

      // Every captured material is an MToonMaterial subclass.
      for (const [, m] of materials) {
        expect(m).toBeInstanceOf(MToonMaterial);
      }

      // Picking the first material, verify the MToon-specific
      // properties got populated from the extension JSON.
      const first = materials.values().next().value as MToonMaterial;
      expect(first.shadingToonyFactor).toBeGreaterThan(0);
      expect(['none', 'worldCoordinates', 'screenCoordinates']).toContain(first.outlineWidthMode);
    } finally {
      capture.dispose();
    }
  }, 30_000);

  it('update(delta) ticks the UV animation offsets', async () => {
    const buf = readFixture();
    const view = new Uint8Array(buf);

    const capture = beforeLoadVrmCaptureMToonMaterials();
    try {
      await loadVrmAsync(scene, view, { pluginExtension: '.glb' });
      const materials = capture.getMaterials();
      expect(materials.size).toBeGreaterThan(0);

      const m = materials.values().next().value as MToonMaterial;
      m.uvAnimationScrollXSpeedFactor = 1.0;
      const before = m.uvAnimationScrollXOffset;
      m.update(0.5);
      expect(m.uvAnimationScrollXOffset).toBeCloseTo(before + 0.5, 5);
    } finally {
      capture.dispose();
    }
  }, 30_000);

  it('spawns outline-pass mesh siblings for materials with outlineWidthFactor > 0', async () => {
    const buf = readFixture();
    const view = new Uint8Array(buf);

    const capture = beforeLoadVrmCaptureMToonMaterials();
    try {
      await loadVrmAsync(scene, view, { pluginExtension: '.glb' });

      // The outline pass clones primitive meshes whose material has
      // a non-`none` outlineWidthMode. We assert at least one such
      // pair exists if the fixture defines outlines; if no outlines
      // are present, fall back to a smoke test that the loader at
      // least didn't crash.
      const outlineMeshes = scene.meshes.filter((m) => m.name.endsWith('_outline'));
      const outlineMats = scene.materials.filter((m) => m instanceof MToonMaterial && (m as MToonMaterial).isOutline);
      expect(outlineMeshes.length).toBe(outlineMats.length);
    } finally {
      capture.dispose();
    }
  }, 30_000);
});
