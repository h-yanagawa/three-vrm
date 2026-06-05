/**
 * sRGB → linear conversion (approximate). Mirrors three-vrm's
 * helper of the same name; VRM 0.x stores gamma-encoded colors but
 * the Babylon material pipeline expects linear.
 */
export function gammaEOTF(e: number): number {
  return Math.pow(e, 2.2);
}
