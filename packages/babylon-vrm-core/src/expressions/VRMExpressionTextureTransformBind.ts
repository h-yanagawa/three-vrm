import { Vector2 } from '@babylonjs/core';
import type { Material, Texture } from '@babylonjs/core';
import type { VRMExpressionBind } from './VRMExpressionBind';

const _v2 = new Vector2();

interface TextureSlot {
  texture: Texture;
  initialOffset: Vector2;
  initialScale: Vector2;
  deltaOffset: Vector2;
  deltaScale: Vector2;
}

/**
 * Material property names that hold a `Texture` we may animate. Babylon
 * names differ from three.js (`map` → `albedoTexture` etc.); we cover
 * the common PBR/Standard slots and leave MToon-specific slots for M6.
 */
const TEXTURE_PROPERTIES: readonly string[] = [
  'albedoTexture',
  'emissiveTexture',
  'bumpTexture',
  'ambientTexture',
  'metallicTexture',
  'opacityTexture',
  'reflectivityTexture',
  // StandardMaterial:
  'diffuseTexture',
  'specularTexture',
];

function isTexture(value: unknown): value is Texture {
  return (
    value != null &&
    typeof value === 'object' &&
    typeof (value as Texture).uOffset === 'number' &&
    typeof (value as Texture).uScale === 'number'
  );
}

/**
 * Drives a Babylon material's texture UV transform from a VRM
 * expression weight. Babylon counterpart of three-vrm's
 * `VRMExpressionTextureTransformBind`.
 *
 * three-vrm clones each animated texture so multiple materials don't
 * fight for the same `offset`/`repeat`. Babylon `Texture` instances
 * carry `uOffset/vOffset/uScale/vScale` directly on the texture, so we
 * follow the same clone-on-bind pattern.
 *
 * The bind reads the textures it can find on the material at
 * construction time and animates each in lockstep — VRMC_vrm gives one
 * (offset, scale) pair per material, applied to all of its texture
 * slots.
 */
export class VRMExpressionTextureTransformBind implements VRMExpressionBind {
  public readonly material: Material;
  public readonly offset: Vector2;
  public readonly scale: Vector2;

  private readonly _slots: TextureSlot[];

  public constructor(args: { material: Material; offset?: Vector2; scale?: Vector2 }) {
    this.material = args.material;
    this.offset = args.offset ?? new Vector2(0, 0);
    this.scale = args.scale ?? new Vector2(1, 1);

    const slots: TextureSlot[] = [];
    const matRecord = this.material as unknown as Record<string, unknown>;

    for (const propertyName of TEXTURE_PROPERTIES) {
      const original = matRecord[propertyName];
      if (!isTexture(original)) continue;

      // Clone so we don't share UV transforms with materials that
      // reference the same texture but aren't part of this expression.
      const cloned = original.clone() as Texture | null;
      if (cloned == null) continue;
      matRecord[propertyName] = cloned;

      slots.push({
        texture: cloned,
        initialOffset: new Vector2(cloned.uOffset, cloned.vOffset),
        initialScale: new Vector2(cloned.uScale, cloned.vScale),
        deltaOffset: new Vector2(this.offset.x, this.offset.y),
        deltaScale: new Vector2(this.scale.x - 1, this.scale.y - 1),
      });
    }

    this._slots = slots;
  }

  public applyWeight(weight: number): void {
    for (const s of this._slots) {
      _v2.copyFrom(s.deltaOffset).scaleInPlace(weight);
      s.texture.uOffset += _v2.x;
      s.texture.vOffset += _v2.y;

      _v2.copyFrom(s.deltaScale).scaleInPlace(weight);
      s.texture.uScale += _v2.x;
      s.texture.vScale += _v2.y;
    }
  }

  public clearAppliedWeight(): void {
    for (const s of this._slots) {
      s.texture.uOffset = s.initialOffset.x;
      s.texture.vOffset = s.initialOffset.y;
      s.texture.uScale = s.initialScale.x;
      s.texture.vScale = s.initialScale.y;
    }
  }
}
