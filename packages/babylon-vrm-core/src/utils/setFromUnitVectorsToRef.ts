import { Quaternion, Vector3 } from '@babylonjs/core';

const _v = new Vector3();

/**
 * Babylon equivalent of `THREE.Quaternion.setFromUnitVectors(from, to)`,
 * writing into `result`. Both inputs are assumed unit length.
 *
 * Algorithm matches three.js: axis = cross(from, to), w = 1 + dot(from, to),
 * then normalize. When `from` and `to` are anti-parallel, dot ≈ -1, so we
 * fall back to any axis perpendicular to `from`.
 *
 * Centralized here because Babylon's stdlib does not expose this primitive,
 * yet VRM math (spring bone, aim/roll constraints) depends on it heavily.
 */
export function setFromUnitVectorsToRef(from: Vector3, to: Vector3, result: Quaternion): Quaternion {
  const dot = Vector3.Dot(from, to);

  if (dot < -1 + 1e-6) {
    // Anti-parallel: pick any axis perpendicular to `from`.
    if (Math.abs(from.x) > Math.abs(from.z)) {
      _v.set(-from.y, from.x, 0);
    } else {
      _v.set(0, -from.z, from.y);
    }
    _v.normalize();
    result.set(_v.x, _v.y, _v.z, 0);
    return result;
  }

  Vector3.CrossToRef(from, to, _v);
  result.set(_v.x, _v.y, _v.z, 1 + dot);
  result.normalize();
  return result;
}
