import type { Vector3 } from '@babylonjs/core';

/**
 * Convert a (unit) direction vector into spherical (azimuth, altitude)
 * coordinates, mirroring three-vrm's `calcAzimuthAltitude`.
 *
 *   azimuth   = atan2(-z, x)  // Y-axis rotation
 *   altitude  = atan2(y, sqrt(x² + z²))
 *
 * Uses three-vrm's right-handed convention. Returns radians.
 */
export function calcAzimuthAltitude(v: Vector3): [number, number] {
  return [Math.atan2(-v.z, v.x), Math.atan2(v.y, Math.sqrt(v.x * v.x + v.z * v.z))];
}
