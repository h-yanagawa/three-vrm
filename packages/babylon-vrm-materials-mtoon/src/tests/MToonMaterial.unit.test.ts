import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Color3, Effect, FreeCamera, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { MToonMaterial } from '../MToonMaterial';

describe('MToonMaterial (unit)', () => {
  let engine: NullEngine;
  let scene: Scene;

  beforeEach(() => {
    engine = new NullEngine({ renderHeight: 64, renderWidth: 64, textureSize: 32 });
    scene = new Scene(engine);
    new FreeCamera('cam', new Vector3(0, 0, -3), scene);
  });

  afterEach(() => {
    scene.dispose();
    engine.dispose();
  });

  it('registers the mtoon shader sources in Effect.ShadersStore on construction', () => {
    new MToonMaterial('m', scene);
    expect(typeof Effect.ShadersStore['mtoonVertexShader']).toBe('string');
    expect(typeof Effect.ShadersStore['mtoonPixelShader']).toBe('string');
    expect(Effect.ShadersStore['mtoonVertexShader']!).toContain('main');
    expect(Effect.ShadersStore['mtoonPixelShader']!).toContain('gl_FragColor');
  });

  it('exposes MToon-specific properties at three-vrm-compatible names', () => {
    const m = new MToonMaterial('m', scene);

    // Setters that expression binds use:
    m.color = new Color3(0.1, 0.2, 0.3);
    m.shadeColorFactor = new Color3(0.4, 0.5, 0.6);
    m.parametricRimColorFactor = new Color3(0.7, 0.8, 0.9);
    m.matcapFactor = new Color3(1, 1, 1);
    m.outlineColorFactor = new Color3(0, 0, 0);
    m.emissive = new Color3(0.2, 0.0, 0.0);

    expect(m.color.r).toBeCloseTo(0.1);
    expect(m.shadeColorFactor.g).toBeCloseTo(0.5);
    expect(m.parametricRimColorFactor.b).toBeCloseTo(0.9);
    expect(m.matcapFactor.r).toBeCloseTo(1);
    expect(m.outlineColorFactor.r).toBeCloseTo(0);
    expect(m.emissive.r).toBeCloseTo(0.2);
  });

  it('update(delta) ticks UV animation offsets', () => {
    const m = new MToonMaterial('m', scene);
    m.uvAnimationScrollXSpeedFactor = 2;
    m.uvAnimationScrollYSpeedFactor = -1;
    m.uvAnimationRotationSpeedFactor = 0.5;

    m.update(0.25);
    expect(m.uvAnimationScrollXOffset).toBeCloseTo(0.5, 5);
    expect(m.uvAnimationScrollYOffset).toBeCloseTo(-0.25, 5);
    expect(m.uvAnimationRotationPhase).toBeCloseTo(0.125, 5);
  });

  it('clone copies every MToon-specific field', () => {
    const m = new MToonMaterial('m', scene);
    m.color = new Color3(0.5, 0.4, 0.3);
    m.shadingToonyFactor = 0.8;
    m.outlineWidthFactor = 0.02;
    m.outlineWidthMode = 'worldCoordinates';
    m.uvAnimationScrollXOffset = 1.5;

    const c = m.clone('m_clone');
    expect(c).toBeInstanceOf(MToonMaterial);
    expect(c.color.r).toBeCloseTo(0.5);
    expect(c.shadingToonyFactor).toBeCloseTo(0.8);
    expect(c.outlineWidthFactor).toBeCloseTo(0.02);
    expect(c.outlineWidthMode).toBe('worldCoordinates');
    expect(c.uvAnimationScrollXOffset).toBeCloseTo(1.5);
    expect(c.isOutline).toBe(false); // Clone defaults to non-outline.
  });
});
