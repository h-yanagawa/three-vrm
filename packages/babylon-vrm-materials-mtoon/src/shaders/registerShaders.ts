import { Effect } from '@babylonjs/core';

// Bundlers handle these `.fx` files via the `text` loader (configured
// in `bin/build.mjs`). The strings are the literal GLSL source.
import vertexShader from './mtoon.vertex.fx';
import fragmentShader from './mtoon.fragment.fx';

const SHADER_NAME = 'mtoon';

/**
 * Registers the MToon vertex/fragment shaders into Babylon's
 * `Effect.ShadersStore`. Always overwrites — under Vite/HMR the
 * bundled `.fx` strings change in place when shaders are edited,
 * so a "register-once" guard would freeze the GL-side shader source
 * to the very first import. Babylon caches compiled `Effect`
 * instances by define string, so we'd still want a separate
 * mechanism (deleting the cache or bumping a defines bit) to make
 * recompile happen — handled below.
 */
export function registerMToonShaders(): string {
  Effect.ShadersStore[`${SHADER_NAME}VertexShader`] = vertexShader as unknown as string;
  Effect.ShadersStore[`${SHADER_NAME}PixelShader`] = fragmentShader as unknown as string;
  return SHADER_NAME;
}

// Vite/HMR hook: when either shader file is edited and reloaded,
// re-register so subsequent material constructions pick up the new
// source AND aggressively invalidate every cached Effect we know
// about so the next bind triggers a fresh GL compile.
if (typeof import.meta !== 'undefined' && (import.meta as { hot?: unknown }).hot) {
  const hot = (import.meta as any).hot;
  const refresh = () => {
    Effect.ShadersStore[`${SHADER_NAME}VertexShader`] = vertexShader as unknown as string;
    Effect.ShadersStore[`${SHADER_NAME}PixelShader`] = fragmentShader as unknown as string;
    // Walk every active Babylon engine → scene → material and:
    //   - drop the cached compiled effects on each MToonMaterial so
    //     the next `isReadyForSubMesh` triggers a new GL compile
    //     against the freshly-registered source string;
    //   - mark the material dirty so Babylon re-evaluates defines.
    // Reach scene(s) via `globalThis.__demo.scene` (the demo exposes
    // it for Playwright debugging). In production this hook never
    // fires, so the dependency is fine.
    /* eslint-disable @typescript-eslint/naming-convention */
    type SceneLike = {
      materials: Array<{
        constructor: { name: string };
        markAsDirty?: (flag: number) => void;
        _drawWrapper?: { _effect: unknown };
        _activeEffect?: unknown;
      }>;
      getEngine?: () => { releaseEffects?: () => void };
    };
    const sc = (globalThis as unknown as { __demo?: { scene?: SceneLike } }).__demo?.scene;
    /* eslint-enable @typescript-eslint/naming-convention */
    if (sc != null) {
      sc.getEngine?.()?.releaseEffects?.();
      for (const mat of sc.materials ?? []) {
        if (mat.constructor.name === 'MToonMaterial') {
          mat._activeEffect = null;
          const dw = mat._drawWrapper;
          if (dw != null) dw._effect = null;
          mat.markAsDirty?.(0xffffffff);
        }
      }
    }
  };
  hot.accept(['./mtoon.vertex.fx', './mtoon.fragment.fx'], refresh);
  // Also accept self-edits to this file.
  hot.accept(refresh);
}
