import {
  Color3,
  DirectionalLight,
  HemisphericLight,
  Matrix,
  PointLight,
  ShaderMaterial,
  SpotLight,
  Vector2,
  Vector4,
} from '@babylonjs/core';
import type { AbstractMesh, BaseTexture, Effect, Light, Scene, SubMesh } from '@babylonjs/core';
import { registerMToonShaders } from './shaders/registerShaders';
import type { MToonMaterialDebugMode } from './MToonMaterialDebugMode';
import type { MToonMaterialOutlineWidthMode } from './MToonMaterialOutlineWidthMode';

const MAX_LIGHTS = 4;

const IDENTITY_UV_TRANSFORM = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

/**
 * Babylon VRMC_materials_mtoon material — Phase A.1 (ShaderMaterial).
 *
 * Subclasses Babylon's `ShaderMaterial` so the engine drives skinning,
 * morph targets, and instancing for free (it injects
 * `bonesDeclaration`/`bonesVertex` and morph chunks based on the mesh).
 *
 * Lighting is *not* delegated to Babylon's built-in include system —
 * MToon's shading model (toon ramp via `linearstep`, optional
 * `shadingShift` texture, no specular) doesn't fit Babylon's
 * `lightingInfo` struct cleanly. Instead, we walk `scene.lights`
 * inside `_bindLights()` and push raw `vLightData{X}` /
 * `vLightDiffuse{X}` / `vLightDirection{X}` uniforms; the fragment
 * shader has its own per-light loop guarded by `LIGHT{X}` defines.
 *
 * Property names mirror three-vrm exactly so
 * `VRMExpressionMaterialColorBind` resolves the same slots
 * (`color`, `emissive`, `shadeColorFactor`, etc.).
 */
export class MToonMaterial extends ShaderMaterial {
  // ── Surface colors ────────────────────────────────────────────────

  /** VRM "lit factor" — the lit (bright) side of the toon ramp. */
  public color: Color3 = new Color3(1, 1, 1);

  /** Alpha-test cutoff (when `needAlphaTesting()` is true). */
  public alphaCutOff = 0.5;

  /** Internal flag toggled by the loader for `MASK` alphaMode. */
  private _alphaTestEnabled = false;

  /** Shaded color (the dark side of the toon ramp). */
  public shadeColorFactor: Color3 = new Color3(1, 1, 1);
  public shadeMultiplyTexture: BaseTexture | null = null;

  /** Base albedo texture (mapped via `mapUvTransform`). */
  public map: BaseTexture | null = null;

  // ── Emissive ──────────────────────────────────────────────────────

  public emissive: Color3 = new Color3(0, 0, 0);
  /** Multiplier applied on top of `emissive`; written to by the HDR-emissive extension. */
  public emissiveIntensity = 1;
  public emissiveMap: BaseTexture | null = null;

  // ── Toon shading parameters ───────────────────────────────────────

  public shadingShiftFactor = 0.0;
  public shadingShiftTexture: BaseTexture | null = null;
  public shadingShiftTextureScale = 1.0;
  public shadingToonyFactor = 0.9;
  public giEqualizationFactor = 0.9;

  // ── Rim & matcap ──────────────────────────────────────────────────

  public matcapFactor: Color3 = new Color3(1, 1, 1);
  public matcapTexture: BaseTexture | null = null;

  public parametricRimColorFactor: Color3 = new Color3(0, 0, 0);
  public rimMultiplyTexture: BaseTexture | null = null;
  public rimLightingMixFactor = 1.0;
  public parametricRimFresnelPowerFactor = 5.0;
  public parametricRimLiftFactor = 0.0;

  // ── Outline ───────────────────────────────────────────────────────

  public outlineWidthMode: MToonMaterialOutlineWidthMode = 'none';
  public outlineWidthFactor = 0.0;
  public outlineWidthMultiplyTexture: BaseTexture | null = null;
  public outlineColorFactor: Color3 = new Color3(0, 0, 0);
  public outlineLightingMixFactor = 1.0;

  // ── UV animation ──────────────────────────────────────────────────

  public uvAnimationMaskTexture: BaseTexture | null = null;
  public uvAnimationScrollXSpeedFactor = 0.0;
  public uvAnimationScrollYSpeedFactor = 0.0;
  public uvAnimationRotationSpeedFactor = 0.0;
  public uvAnimationScrollXOffset = 0.0;
  public uvAnimationScrollYOffset = 0.0;
  public uvAnimationRotationPhase = 0.0;

  // ── Misc ──────────────────────────────────────────────────────────

  public mtoonDebugMode: MToonMaterialDebugMode = 'none';

  /** Set to true on the cloned outline-pass material. */
  public isOutline = false;

  /** Mirror of three-vrm's `transparentWithZWrite`. Maps to `forceDepthWrite`. */
  public transparentWithZWrite = false;

  // Cached scratch storage so `_bindLights` doesn't allocate per
  // frame.
  private static readonly _lightDataScratch: Vector4[] = Array.from(
    { length: MAX_LIGHTS },
    () => new Vector4(0, 0, 0, 0),
  );
  private static readonly _lightDiffuseScratch: Vector4[] = Array.from(
    { length: MAX_LIGHTS },
    () => new Vector4(0, 0, 0, 0),
  );
  private static readonly _lightDirectionScratch: Vector4[] = Array.from(
    { length: MAX_LIGHTS },
    () => new Vector4(0, 0, 0, 0),
  );

  public constructor(name: string, scene: Scene) {
    const shaderName = registerMToonShaders();
    super(
      name,
      scene,
      { vertex: shaderName, fragment: shaderName },
      {
        attributes: ['position', 'normal', 'uv', 'color'],
        uniforms: [
          // Built-ins
          'world',
          'view',
          'viewProjection',
          // Surface
          'litFactor',
          'opacity',
          'shadeColorFactor',
          'shadeMultiplyTextureUvTransform',
          // Toon
          'shadingShiftFactor',
          'shadingToonyFactor',
          'shadingShiftTextureUvTransform',
          'shadingShiftTextureScale',
          'giEqualizationFactor',
          // Rim
          'parametricRimColorFactor',
          'rimMultiplyTextureUvTransform',
          'rimLightingMixFactor',
          'parametricRimFresnelPowerFactor',
          'parametricRimLiftFactor',
          // Matcap
          'matcapFactor',
          'matcapTextureUvTransform',
          // Emissive
          'emissive',
          'emissiveIntensity',
          'emissiveMapUvTransform',
          // Outline
          'outlineWidthFactor',
          'outlineWidthMultiplyTextureUvTransform',
          'outlineColorFactor',
          'outlineLightingMixFactor',
          // UV anim
          'uvAnimationMaskTextureUvTransform',
          'uvAnimationScrollXOffset',
          'uvAnimationScrollYOffset',
          'uvAnimationRotationPhase',
          // Map
          'mapUvTransform',
          // Alpha
          'alphaCutoff',
          // Lights (manually pushed; one set per LIGHT{X})
          'vLightData0',
          'vLightDiffuse0',
          'vLightDirection0',
          'vLightData1',
          'vLightDiffuse1',
          'vLightDirection1',
          'vLightData2',
          'vLightDiffuse2',
          'vLightDirection2',
          'vLightData3',
          'vLightDiffuse3',
          'vLightDirection3',
          // Ambient
          'vAmbientColor',
          'vEyePosition',
        ],
        samplers: [
          'map',
          'shadeMultiplyTexture',
          'shadingShiftTexture',
          'rimMultiplyTexture',
          'matcapTexture',
          'emissiveMap',
          'outlineWidthMultiplyTexture',
          'uvAnimationMaskTexture',
        ],
        defines: [],
        needAlphaBlending: false,
        needAlphaTesting: false,
      },
    );

    // Ensure render-order-friendly defaults; the loader extension may
    // override these per material.
    this.backFaceCulling = true;

    // Drive the once-per-bind uniform refresh from a single observer
    // — Babylon ShaderMaterial calls this after the world matrix is
    // bound and before the draw, which is exactly when we want our
    // light + texture + scalar uniforms in place.
    this.onBindObservable.add((mesh) => {
      const effect = this.getEffect();
      if (effect == null) return;
      this._bindUniforms(effect, mesh as AbstractMesh);
    });
  }

  public override clone(name: string): MToonMaterial {
    const out = new MToonMaterial(name, this.getScene());
    // Surface
    out.color = this.color.clone();
    out.shadeColorFactor = this.shadeColorFactor.clone();
    out.shadeMultiplyTexture = this.shadeMultiplyTexture;
    out.map = this.map;
    out.alphaCutOff = this.alphaCutOff;
    out._alphaTestEnabled = this._alphaTestEnabled;
    // Emissive
    out.emissive = this.emissive.clone();
    out.emissiveIntensity = this.emissiveIntensity;
    out.emissiveMap = this.emissiveMap;
    // Toon
    out.shadingShiftFactor = this.shadingShiftFactor;
    out.shadingShiftTexture = this.shadingShiftTexture;
    out.shadingShiftTextureScale = this.shadingShiftTextureScale;
    out.shadingToonyFactor = this.shadingToonyFactor;
    out.giEqualizationFactor = this.giEqualizationFactor;
    // Rim & matcap
    out.matcapFactor = this.matcapFactor.clone();
    out.matcapTexture = this.matcapTexture;
    out.parametricRimColorFactor = this.parametricRimColorFactor.clone();
    out.rimMultiplyTexture = this.rimMultiplyTexture;
    out.rimLightingMixFactor = this.rimLightingMixFactor;
    out.parametricRimFresnelPowerFactor = this.parametricRimFresnelPowerFactor;
    out.parametricRimLiftFactor = this.parametricRimLiftFactor;
    // Outline
    out.outlineWidthMode = this.outlineWidthMode;
    out.outlineWidthFactor = this.outlineWidthFactor;
    out.outlineWidthMultiplyTexture = this.outlineWidthMultiplyTexture;
    out.outlineColorFactor = this.outlineColorFactor.clone();
    out.outlineLightingMixFactor = this.outlineLightingMixFactor;
    // UV anim
    out.uvAnimationMaskTexture = this.uvAnimationMaskTexture;
    out.uvAnimationScrollXSpeedFactor = this.uvAnimationScrollXSpeedFactor;
    out.uvAnimationScrollYSpeedFactor = this.uvAnimationScrollYSpeedFactor;
    out.uvAnimationRotationSpeedFactor = this.uvAnimationRotationSpeedFactor;
    out.uvAnimationScrollXOffset = this.uvAnimationScrollXOffset;
    out.uvAnimationScrollYOffset = this.uvAnimationScrollYOffset;
    out.uvAnimationRotationPhase = this.uvAnimationRotationPhase;
    // Misc
    out.mtoonDebugMode = this.mtoonDebugMode;
    out.transparentWithZWrite = this.transparentWithZWrite;
    out.alpha = this.alpha;
    out.alphaMode = this.alphaMode;
    out.backFaceCulling = this.backFaceCulling;
    out.forceDepthWrite = this.forceDepthWrite;
    return out;
  }

  public override needAlphaTesting(): boolean {
    return this._alphaTestEnabled;
  }

  public setAlphaTesting(on: boolean): void {
    this._alphaTestEnabled = on;
  }

  /** Per-frame UV animation tick. Driver code calls this each frame. */
  public update(delta: number): void {
    this.uvAnimationScrollXOffset += delta * this.uvAnimationScrollXSpeedFactor;
    this.uvAnimationScrollYOffset += delta * this.uvAnimationScrollYSpeedFactor;
    this.uvAnimationRotationPhase += delta * this.uvAnimationRotationSpeedFactor;
  }

  public getUVAnimationParameters(): { offset: Vector2; rotation: number } {
    return {
      offset: new Vector2(this.uvAnimationScrollXOffset, this.uvAnimationScrollYOffset),
      rotation: this.uvAnimationRotationPhase,
    };
  }

  /**
   * Hook called from the base `ShaderMaterial.isReady`. We piggyback
   * to push texture-presence defines (`USE_MAP`, `USE_SHADEMULTIPLYTEXTURE`,
   * etc.) before the effect is compiled, plus the per-frame light
   * count. ShaderMaterial holds defines as a string list, so we
   * re-derive them every check. Cheap because Babylon caches the
   * compiled effect by define string.
   */
  public override isReadyForSubMesh(mesh: AbstractMesh, subMesh: SubMesh, useInstances?: boolean): boolean {
    this._refreshDefines(mesh);
    return super.isReadyForSubMesh(mesh, subMesh, useInstances);
  }

  // ───────────────────────────── helpers ────────────────────────────

  private _refreshDefines(mesh: AbstractMesh): void {
    // Recompute the define array from the current property state.
    // ShaderMaterial constructor was given an empty defines array; we
    // overwrite the public `options.defines` field every time.
    const defines: string[] = [];

    if (this.map != null) defines.push('#define USE_MAP');
    if (this.shadeMultiplyTexture != null) defines.push('#define USE_SHADEMULTIPLYTEXTURE');
    if (this.shadingShiftTexture != null) defines.push('#define USE_SHADINGSHIFTTEXTURE');
    if (this.rimMultiplyTexture != null) defines.push('#define USE_RIMMULTIPLYTEXTURE');
    if (this.matcapTexture != null) defines.push('#define USE_MATCAPTEXTURE');
    if (this.emissiveMap != null) defines.push('#define USE_EMISSIVEMAP');
    if (this.outlineWidthMultiplyTexture != null) defines.push('#define USE_OUTLINEWIDTHMULTIPLYTEXTURE');
    if (this.uvAnimationMaskTexture != null) defines.push('#define USE_UVANIMATIONMASKTEXTURE');

    // MTOON_USE_UV is on whenever any UV-driven feature is active.
    const usesUv =
      this.map != null ||
      this.shadeMultiplyTexture != null ||
      this.shadingShiftTexture != null ||
      this.rimMultiplyTexture != null ||
      this.emissiveMap != null ||
      this.outlineWidthMultiplyTexture != null ||
      this.uvAnimationMaskTexture != null ||
      this.uvAnimationScrollXSpeedFactor !== 0 ||
      this.uvAnimationScrollYSpeedFactor !== 0 ||
      this.uvAnimationRotationSpeedFactor !== 0;
    if (usesUv) defines.push('#define MTOON_USE_UV');

    if (this.isOutline) defines.push('#define OUTLINE');

    if (this.alphaMode === 0 && this.alpha >= 1.0 && !this.needAlphaTesting()) {
      defines.push('#define OPAQUE');
    }
    if (this.needAlphaTesting()) defines.push('#define ALPHATEST');

    // Light count: count enabled lights up to MAX_LIGHTS, push a
    // LIGHT{i} define for each.
    const scene = this.getScene();
    let lightIndex = 0;
    for (const light of scene.lights) {
      if (lightIndex >= MAX_LIGHTS) break;
      if (!light.isEnabled() || !light.isReady()) continue;
      if (!light.canAffectMesh(mesh)) continue;
      defines.push(`#define LIGHT${lightIndex}`);
      lightIndex++;
    }

    // Debug
    switch (this.mtoonDebugMode) {
      case 'normal':
        defines.push('#define DEBUG_NORMAL');
        break;
      case 'litShadeRate':
        defines.push('#define DEBUG_LITSHADERATE');
        break;
      case 'uv':
        defines.push('#define DEBUG_UV');
        break;
    }

    if (mesh.isVerticesDataPresent('color')) defines.push('#define VERTEXCOLOR');

    // Mutate ShaderMaterial's options array. Babylon recompiles when
    // the joined string changes. Index access dodges
    // `naming-convention`'s no-leading-underscore rule on a private
    // Babylon field we don't own.
    const opts = (this as unknown as Record<string, { defines: string[] }>)['_options'];
    opts.defines = defines;
  }

  private _bindUniforms(effect: Effect, mesh: AbstractMesh): void {
    // ── Surface colors ───────────────────────────────────────────
    effect.setColor3('litFactor', this.color);
    effect.setFloat('opacity', this.alpha);

    effect.setColor3('shadeColorFactor', this.shadeColorFactor);
    if (this.shadeMultiplyTexture != null) {
      effect.setTexture('shadeMultiplyTexture', this.shadeMultiplyTexture);
      effect.setMatrix3x3('shadeMultiplyTextureUvTransform', getTextureUvTransform(this.shadeMultiplyTexture));
    }

    if (this.map != null) {
      effect.setTexture('map', this.map);
      effect.setMatrix3x3('mapUvTransform', getTextureUvTransform(this.map));
    }

    // ── Toon shading ─────────────────────────────────────────────
    effect.setFloat('shadingShiftFactor', this.shadingShiftFactor);
    effect.setFloat('shadingToonyFactor', this.shadingToonyFactor);
    effect.setFloat('giEqualizationFactor', this.giEqualizationFactor);
    if (this.shadingShiftTexture != null) {
      effect.setTexture('shadingShiftTexture', this.shadingShiftTexture);
      effect.setMatrix3x3('shadingShiftTextureUvTransform', getTextureUvTransform(this.shadingShiftTexture));
      effect.setFloat('shadingShiftTextureScale', this.shadingShiftTextureScale);
    }

    // ── Rim & matcap ─────────────────────────────────────────────
    effect.setColor3('parametricRimColorFactor', this.parametricRimColorFactor);
    effect.setFloat('rimLightingMixFactor', this.rimLightingMixFactor);
    effect.setFloat('parametricRimFresnelPowerFactor', this.parametricRimFresnelPowerFactor);
    effect.setFloat('parametricRimLiftFactor', this.parametricRimLiftFactor);
    if (this.rimMultiplyTexture != null) {
      effect.setTexture('rimMultiplyTexture', this.rimMultiplyTexture);
      effect.setMatrix3x3('rimMultiplyTextureUvTransform', getTextureUvTransform(this.rimMultiplyTexture));
    }
    if (this.matcapTexture != null) {
      effect.setColor3('matcapFactor', this.matcapFactor);
      effect.setTexture('matcapTexture', this.matcapTexture);
      effect.setMatrix3x3('matcapTextureUvTransform', getTextureUvTransform(this.matcapTexture));
    }

    // ── Emissive ─────────────────────────────────────────────────
    effect.setColor3('emissive', this.emissive);
    effect.setFloat('emissiveIntensity', this.emissiveIntensity);
    if (this.emissiveMap != null) {
      effect.setTexture('emissiveMap', this.emissiveMap);
      effect.setMatrix3x3('emissiveMapUvTransform', getTextureUvTransform(this.emissiveMap));
    }

    // ── Outline ──────────────────────────────────────────────────
    effect.setFloat('outlineWidthFactor', this.outlineWidthFactor);
    effect.setColor3('outlineColorFactor', this.outlineColorFactor);
    effect.setFloat('outlineLightingMixFactor', this.outlineLightingMixFactor);
    if (this.outlineWidthMultiplyTexture != null) {
      effect.setTexture('outlineWidthMultiplyTexture', this.outlineWidthMultiplyTexture);
      effect.setMatrix3x3(
        'outlineWidthMultiplyTextureUvTransform',
        getTextureUvTransform(this.outlineWidthMultiplyTexture),
      );
    }

    // ── UV animation ─────────────────────────────────────────────
    effect.setFloat('uvAnimationScrollXOffset', this.uvAnimationScrollXOffset);
    effect.setFloat('uvAnimationScrollYOffset', this.uvAnimationScrollYOffset);
    effect.setFloat('uvAnimationRotationPhase', this.uvAnimationRotationPhase);
    if (this.uvAnimationMaskTexture != null) {
      effect.setTexture('uvAnimationMaskTexture', this.uvAnimationMaskTexture);
      effect.setMatrix3x3('uvAnimationMaskTextureUvTransform', getTextureUvTransform(this.uvAnimationMaskTexture));
    }

    // ── Alpha test ───────────────────────────────────────────────
    if (this.needAlphaTesting()) effect.setFloat('alphaCutoff', this.alphaCutOff);

    // ── Ambient + view position ──────────────────────────────────
    const scene = this.getScene();
    const ambient = scene.ambientColor;
    effect.setFloat3('vAmbientColor', ambient.r, ambient.g, ambient.b);
    const cam = scene.activeCamera;
    if (cam != null) {
      effect.setFloat3('vEyePosition', cam.position.x, cam.position.y, cam.position.z);
    }

    // ── Lights ───────────────────────────────────────────────────
    this._bindLights(effect, mesh);
  }

  private _bindLights(effect: Effect, mesh: AbstractMesh): void {
    const scene = this.getScene();
    let lightIndex = 0;
    for (const light of scene.lights) {
      if (lightIndex >= MAX_LIGHTS) break;
      if (!light.isEnabled() || !light.isReady()) continue;
      if (!light.canAffectMesh(mesh)) continue;

      const dataU = MToonMaterial._lightDataScratch[lightIndex]!;
      const diffU = MToonMaterial._lightDiffuseScratch[lightIndex]!;
      const dirU = MToonMaterial._lightDirectionScratch[lightIndex]!;

      packLight(light, dataU, diffU, dirU);

      effect.setVector4(`vLightData${lightIndex}`, dataU);
      effect.setVector4(`vLightDiffuse${lightIndex}`, diffU);
      effect.setVector4(`vLightDirection${lightIndex}`, dirU);

      lightIndex++;
    }
  }
}

/**
 * Pack one Babylon light into the `(vLightData, vLightDiffuse, vLightDirection)`
 * tuple our shader's per-light loop reads.
 *
 *   - directional: data.xyz = direction (toward light), data.w = 1
 *   - point      : data.xyz = world position           , data.w = 0
 *   - spot       : data.xyz = world position           , data.w = 0
 *                  direction.xyz = light direction, direction.w = cos(angle)
 *   - hemispheric: treated as a directional from the up vector
 */
function packLight(light: Light, data: Vector4, diffuse: Vector4, direction: Vector4): void {
  const c = light.diffuse;
  diffuse.set(c.r * light.intensity, c.g * light.intensity, c.b * light.intensity, 0);
  direction.set(0, 0, 0, 0);

  if (light instanceof DirectionalLight) {
    const d = light.direction;
    data.set(d.x, d.y, d.z, 1);
    direction.set(d.x, d.y, d.z, 0);
    return;
  }

  if (light instanceof SpotLight) {
    const p = light.position;
    const d = light.direction;
    data.set(p.x, p.y, p.z, 0);
    direction.set(d.x, d.y, d.z, Math.cos(light.angle * 0.5));
    return;
  }

  if (light instanceof PointLight) {
    const p = light.position;
    data.set(p.x, p.y, p.z, 0);
    return;
  }

  if (light instanceof HemisphericLight) {
    const d = light.direction;
    data.set(d.x, d.y, d.z, 1);
    direction.set(d.x, d.y, d.z, 0);
    return;
  }

  // Unknown light type — fall back to directional from world Y.
  data.set(0, 1, 0, 1);
}

/**
 * Babylon textures expose `getTextureMatrix()` (4x4) for UV transform.
 * Pull the upper-left 3x3 (drop the unused row/col) into a Float32Array
 * laid out for `effect.setMatrix3x3(name, array)`.
 */
function getTextureUvTransform(tex: BaseTexture): Float32Array {
  const m = (tex as { getTextureMatrix?: () => Matrix }).getTextureMatrix?.();
  if (m == null) return IDENTITY_UV_TRANSFORM;
  const e = m.m;
  // Babylon Matrix is column-major; setMatrix3x3 expects 9 floats in
  // column-major order too, so we copy the upper-left 3x3 directly.
  const out = new Float32Array(9);
  out[0] = e[0]!;
  out[1] = e[1]!;
  out[2] = e[2]!;
  out[3] = e[4]!;
  out[4] = e[5]!;
  out[5] = e[6]!;
  out[6] = e[8]!;
  out[7] = e[9]!;
  out[8] = e[10]!;
  return out;
}
