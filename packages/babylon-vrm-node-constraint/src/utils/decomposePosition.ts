import type { Matrix, Vector3 } from '@babylonjs/core';

/**
 * Extracts the translation component of a Babylon `Matrix` into the
 * given Vector3 ref. Babylon stores the translation in matrix elements
 * `[12, 13, 14]` (column-major).
 */
export function decomposePosition(matrix: Matrix, target: Vector3): Vector3 {
  const m = matrix.m;
  target.set(m[12], m[13], m[14]);
  return target;
}
