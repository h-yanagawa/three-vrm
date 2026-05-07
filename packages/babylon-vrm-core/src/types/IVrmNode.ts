import type { Matrix, Quaternion, Vector3 } from '@babylonjs/core';

/**
 * Engine-thin node abstraction used by VRM math layers.
 *
 * Mirrors the subset of `THREE.Object3D` that three-vrm relies on
 * (`matrix`, `matrixWorld`, `quaternion`, `position`, `parent`,
 * `updateWorldMatrix`). In Babylon, the closest match is
 * {@link https://doc.babylonjs.com/typedoc/classes/BABYLON.TransformNode | TransformNode}.
 *
 * Pure-math classes (spring bones, constraints, look-at) consume this
 * interface so they don't depend on `BABYLON.TransformNode` directly,
 * making them easier to unit-test against fakes.
 */
export interface IVrmNode {
  /**
   * Local position. Mutating this dirties the world matrix on the next
   * {@link computeWorldMatrix} call.
   */
  readonly position: Vector3;

  /**
   * Local rotation. Always non-null on a VRM node — callers may write
   * directly. Setting `null` is not supported (Babylon allows it but
   * VRM math always wants a quaternion).
   */
  rotationQuaternion: Quaternion;

  /**
   * Local scale.
   */
  readonly scaling: Vector3;

  /**
   * Parent node, or `null` for a root.
   */
  readonly parent: IVrmNode | null;

  /**
   * Returns the (cached) local TRS matrix.
   */
  getLocalMatrix(): Matrix;

  /**
   * Returns the (cached) world matrix. Caller is responsible for
   * calling {@link computeWorldMatrix} first if a fresh value is needed.
   */
  getWorldMatrix(): Matrix;

  /**
   * Forces a recomputation of the world matrix. Equivalent to
   * three.js `Object3D.updateWorldMatrix(false, false)` when called
   * with `force=true`.
   */
  computeWorldMatrix(force: boolean): Matrix;
}
