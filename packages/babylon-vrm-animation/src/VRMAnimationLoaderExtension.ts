import type { IDisposable } from '@babylonjs/core';
import type { IGLTFLoaderExtension } from '@babylonjs/loaders/glTF/glTFFileLoader';
import type { GLTFLoader } from '@babylonjs/loaders/glTF/2.0/glTFLoader';
import { parseVrmAnimation } from './parseVrmAnimation';
import type { VRMAnimation } from './VRMAnimation';

const NAME = 'VRMC_vrm_animation';

/**
 * Babylon `IGLTFLoaderExtension` for `.vrma` files. Parses the
 * VRMC_vrm_animation extension during `onReady` (when accessor data
 * has been resolved) and exposes the resulting `VRMAnimation[]` on
 * `runtime`.
 */
export class VRMAnimationLoaderExtension implements IGLTFLoaderExtension, IDisposable {
  public readonly name: string = NAME;
  public enabled: boolean = true;

  private _loader: GLTFLoader;

  /**
   * Filled in `onReady`. `null` until parsing completes; consumers
   * should `await` `runtimePromise` for a deterministic result.
   */
  public animations: VRMAnimation[] | null = null;
  public runtimePromise: Promise<VRMAnimation[] | null>;
  private _resolveRuntime!: (v: VRMAnimation[] | null) => void;

  public constructor(loader: GLTFLoader) {
    this._loader = loader;
    this.runtimePromise = new Promise((resolve) => (this._resolveRuntime = resolve));
  }

  public dispose(): void {
    this.animations = null;
  }

  public onReady(): void {
    // Run async; the loader doesn't await `onReady` returns, so we
    // signal completion via `runtimePromise`.
    parseVrmAnimation(this._loader)
      .then((animations) => {
        this.animations = animations;
        this._resolveRuntime(animations);
      })
      .catch((err) => {
        console.error('VRMAnimationLoaderExtension: parse failed', err);
        this._resolveRuntime(null);
      });
  }
}
