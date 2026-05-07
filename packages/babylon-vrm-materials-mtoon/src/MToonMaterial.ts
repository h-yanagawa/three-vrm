import { Color3, PBRMaterial, Vector2 } from '@babylonjs/core';
import type { BaseTexture, Scene } from '@babylonjs/core';
import type { MToonMaterialDebugMode } from './MToonMaterialDebugMode';
import type { MToonMaterialOutlineWidthMode } from './MToonMaterialOutlineWidthMode';

/**
 * Babylon VRMC_materials_mtoon material — Phase A.0 (PBR fallback).
 *
 * three-vrm ships a full custom toon shader (mtoon.frag/vert). The
 * Babylon port lands in two stages:
 *   - **A.0 (this file)**: subclass `PBRMaterial` so VRMs at least
 *     load and keep textures + base colors. Every MToon-specific
 *     property is stored verbatim so loader plugins, expression
 *     binds, and HDR-emissive integration all keep working
 *     surface-level.
 *   - **A.1 (TODO)**: replace the PBR base with a custom
 *     `ShaderMaterial` running ported MToon GLSL with shaded color,
 *     matcap, parametric rim, outline pass, and UV animation.
 *
 * Property names mirror three-vrm exactly so
 * `VRMExpressionMaterialColorBind` resolves the same slots
 * (`color`, `emissive`, `shadeColorFactor`,
 * `parametricRimColorFactor`, `matcapFactor`, `outlineColorFactor`).
 */
export class MToonMaterial extends PBRMaterial {
  // ── Color slots — exposed because expression binds write to them. ──

  /**
   * VRM "lit factor". Aliased to `albedoColor` so PBR rendering picks
   * it up; expression binds also write to `color`.
   */
  public get color(): Color3 {
    return this.albedoColor;
  }
  public set color(value: Color3) {
    this.albedoColor = value;
  }

  // `emissive` and `emissiveIntensity` are inherited from PBRMaterial.

  /** Shaded color (the dark side of the toon ramp). PBR fallback ignores it. */
  public shadeColorFactor: Color3 = new Color3(0, 0, 0);
  public shadeMultiplyTexture: BaseTexture | null = null;

  /** Matcap color tint. */
  public matcapFactor: Color3 = new Color3(1, 1, 1);
  public matcapTexture: BaseTexture | null = null;

  /** Parametric rim color (added on top of the diffuse). */
  public parametricRimColorFactor: Color3 = new Color3(0, 0, 0);
  public rimMultiplyTexture: BaseTexture | null = null;
  public rimLightingMixFactor = 1.0;
  public parametricRimFresnelPowerFactor = 5.0;
  public parametricRimLiftFactor = 0.0;

  /** Toon shading parameters. */
  public shadingShiftFactor = 0.0;
  public shadingShiftTexture: BaseTexture | null = null;
  public shadingShiftTextureScale = 1.0;
  public shadingToonyFactor = 0.9;
  public giEqualizationFactor = 0.9;

  /** Outline. */
  public outlineWidthMode: MToonMaterialOutlineWidthMode = 'none';
  public outlineWidthFactor = 0.0;
  public outlineWidthMultiplyTexture: BaseTexture | null = null;
  public outlineColorFactor: Color3 = new Color3(0, 0, 0);
  public outlineLightingMixFactor = 1.0;

  /** UV animation. Driver code should call `update(delta)` per frame. */
  public uvAnimationMaskTexture: BaseTexture | null = null;
  public uvAnimationScrollXSpeedFactor = 0.0;
  public uvAnimationScrollYSpeedFactor = 0.0;
  public uvAnimationRotationSpeedFactor = 0.0;
  public uvAnimationScrollXOffset = 0.0;
  public uvAnimationScrollYOffset = 0.0;
  public uvAnimationRotationPhase = 0.0;

  /**
   * Debug visualization mode. PBR fallback ignores this. Renamed
   * from three-vrm's `debugMode` because Babylon's `PBRMaterial`
   * already has a numeric `debugMode` field.
   */
  public mtoonDebugMode: MToonMaterialDebugMode = 'none';

  /**
   * Set when this material clone is the back-face outline pass. The
   * loader plugin builds the outline mesh by cloning the surface
   * material and flipping this flag plus `sideOrientation`.
   */
  public isOutline = false;

  /**
   * Whether transparency uses Z-write (VRM 0.x semantics). Mapped to
   * Babylon's `forceDepthWrite` if true (alpha needs depth write).
   */
  public transparentWithZWrite = false;

  public constructor(name: string, scene: Scene) {
    super(name, scene);
    // PBR defaults that mimic the unlit-ish look of MToon's surface
    // pass. Fine-tuning lands in A.1.
    this.metallic = 0;
    this.roughness = 1;
    this.useAlphaFromAlbedoTexture = true;
  }

  /**
   * Per-frame UV animation tick. Phase A.0 only updates the offset
   * counters; A.1 will multiply them into a `mat3` uniform.
   */
  public update(delta: number): void {
    this.uvAnimationScrollXOffset += delta * this.uvAnimationScrollXSpeedFactor;
    this.uvAnimationScrollYOffset += delta * this.uvAnimationScrollYSpeedFactor;
    this.uvAnimationRotationPhase += delta * this.uvAnimationRotationSpeedFactor;
  }

  /**
   * Stable shape for the (offset, rotation, scale) tuple a future
   * shader path will hand to its UV-transform uniforms.
   */
  public getUVAnimationParameters(): { offset: Vector2; rotation: number } {
    return {
      offset: new Vector2(this.uvAnimationScrollXOffset, this.uvAnimationScrollYOffset),
      rotation: this.uvAnimationRotationPhase,
    };
  }
}
