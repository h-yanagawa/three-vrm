import { Color3 } from '@babylonjs/core';
import type { Material, PBRMaterial, StandardMaterial } from '@babylonjs/core';
import type { VRMExpressionBind } from './VRMExpressionBind';
import type { VRMExpressionMaterialColorType } from './VRMExpressionMaterialColorType';

const _color = new Color3();

interface ColorSlot {
  property: keyof PBRMaterial | keyof StandardMaterial | string;
  initial: Color3;
  delta: Color3;
}

interface AlphaSlot {
  property: 'alpha';
  initial: number;
  delta: number;
}

/**
 * Map from a VRM material-color "type" string to the Babylon material
 * property that holds that color. Returns `null` when the material type
 * does not support this VRM color slot.
 *
 * MToon-specific slots (shadeColor, matcapColor, rimColor, outlineColor)
 * are deferred to M6 when the Babylon MToonMaterial lands. For now they
 * silently no-op so VRMs that reference them still load.
 */
function resolveColorProperty(material: Material, type: VRMExpressionMaterialColorType): string | null {
  const isPbr = (material as PBRMaterial).albedoColor !== undefined;
  const isStandard = (material as StandardMaterial).diffuseColor !== undefined;

  if (type === 'color') {
    if (isPbr) return 'albedoColor';
    if (isStandard) return 'diffuseColor';
    return null;
  }

  if (type === 'emissionColor') {
    if (isPbr || isStandard) return 'emissiveColor';
    return null;
  }

  // MToon-only color slots — wired up in M6.
  return null;
}

function resolveAlphaProperty(material: Material, type: VRMExpressionMaterialColorType): 'alpha' | null {
  if (type !== 'color') return null;
  // Both PBRMaterial and StandardMaterial expose `alpha` directly.
  if ((material as PBRMaterial).alpha !== undefined) return 'alpha';
  return null;
}

/**
 * Drives a Babylon material's color/alpha slot from a VRM expression
 * weight. Babylon counterpart of three-vrm's
 * `VRMExpressionMaterialColorBind`.
 *
 * Like three-vrm we capture the material's initial color at
 * construction, store a (target − initial) delta, and on each
 * `applyWeight` accumulate `delta * weight` onto the slot. Multiple
 * expressions stack additively.
 */
export class VRMExpressionMaterialColorBind implements VRMExpressionBind {
  public readonly material: Material;
  public readonly type: VRMExpressionMaterialColorType;
  public readonly targetValue: Color3;
  public readonly targetAlpha: number;

  private readonly _colorSlot: ColorSlot | null;
  private readonly _alphaSlot: AlphaSlot | null;

  public constructor(args: {
    material: Material;
    type: VRMExpressionMaterialColorType;
    targetValue: Color3;
    targetAlpha?: number;
  }) {
    this.material = args.material;
    this.type = args.type;
    this.targetValue = args.targetValue;
    this.targetAlpha = args.targetAlpha ?? 1.0;

    const colorProperty = resolveColorProperty(this.material, this.type);
    const alphaProperty = resolveAlphaProperty(this.material, this.type);

    if (colorProperty != null) {
      const current = (this.material as unknown as Record<string, Color3>)[colorProperty];
      const initial = current.clone();
      const delta = new Color3(
        this.targetValue.r - initial.r,
        this.targetValue.g - initial.g,
        this.targetValue.b - initial.b,
      );
      this._colorSlot = { property: colorProperty, initial, delta };
    } else {
      this._colorSlot = null;
    }

    if (alphaProperty != null) {
      const current = (this.material as unknown as { alpha: number }).alpha;
      this._alphaSlot = {
        property: alphaProperty,
        initial: current,
        delta: this.targetAlpha - current,
      };
    } else {
      this._alphaSlot = null;
    }
  }

  public applyWeight(weight: number): void {
    if (this._colorSlot != null) {
      const target = (this.material as unknown as Record<string, Color3>)[this._colorSlot.property];
      _color.copyFrom(this._colorSlot.delta);
      target.r += _color.r * weight;
      target.g += _color.g * weight;
      target.b += _color.b * weight;
    }
    if (this._alphaSlot != null) {
      const m = this.material as unknown as { alpha: number };
      m.alpha = m.alpha + this._alphaSlot.delta * weight;
    }
  }

  public clearAppliedWeight(): void {
    if (this._colorSlot != null) {
      const target = (this.material as unknown as Record<string, Color3>)[this._colorSlot.property];
      target.copyFrom(this._colorSlot.initial);
    }
    if (this._alphaSlot != null) {
      (this.material as unknown as { alpha: number }).alpha = this._alphaSlot.initial;
    }
  }
}
