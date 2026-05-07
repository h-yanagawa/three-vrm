import { Effect } from '@babylonjs/core';

// Bundlers handle these `.fx` files via the `text` loader (configured
// in `bin/build.mjs`). The strings are the literal GLSL source.
import vertexShader from './mtoon.vertex.fx';
import fragmentShader from './mtoon.fragment.fx';

const SHADER_NAME = 'mtoon';

let registered = false;

/**
 * Registers the MToon vertex/fragment shaders into Babylon's
 * `Effect.ShadersStore`. Idempotent — safe to call from every
 * `MToonMaterial` constructor. The store key follows Babylon's
 * convention: `<name>VertexShader` / `<name>PixelShader`.
 */
export function registerMToonShaders(): string {
  if (!registered) {
    Effect.ShadersStore[`${SHADER_NAME}VertexShader`] = vertexShader as unknown as string;
    Effect.ShadersStore[`${SHADER_NAME}PixelShader`] = fragmentShader as unknown as string;
    registered = true;
  }
  return SHADER_NAME;
}
