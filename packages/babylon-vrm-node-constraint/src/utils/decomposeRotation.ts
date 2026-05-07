import { Quaternion, Vector3 } from '@babylonjs/core';
import type { Matrix } from '@babylonjs/core';

const _scaleScratch = new Vector3();
const _translationScratch = new Vector3();

/**
 * Extracts the rotation component of a Babylon `Matrix` into the given
 * Quaternion ref. Babylon's `Matrix.decompose` order is
 * `(scale, rotation, translation)`.
 */
export function decomposeRotation(matrix: Matrix, target: Quaternion): Quaternion {
  matrix.decompose(_scaleScratch, target, _translationScratch);
  return target;
}
