/**
 * Wraps `angle` (radians) into `[-π, π]` by subtracting full turns.
 */
export function sanitizeAngle(angle: number): number {
  const TWO_PI = 2 * Math.PI;
  const turn = Math.round(angle / TWO_PI);
  return angle - turn * TWO_PI;
}
