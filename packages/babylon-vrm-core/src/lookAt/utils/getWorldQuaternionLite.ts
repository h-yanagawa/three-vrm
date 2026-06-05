import { Vector3 } from '@babylonjs/core';
import type { Quaternion, TransformNode } from '@babylonjs/core';

// Module-local scratch — Babylon's `TmpVectors` isn't exported on the
// UMD bundle, so the demos can't reach it through the shim. Keeping
// our own scratch is also faster than tearing through TmpVectors.
const _scaleScratch = new Vector3();
const _translationScratch = new Vector3();

/**
 * Decomposes a TransformNode's world matrix into a quaternion. Faster
 * than `node.getAbsoluteRotationQuaternion()` because it avoids
 * recomputing the world matrix when it's already cached.
 */
export function getWorldQuaternionLite(node: TransformNode, out: Quaternion): Quaternion {
  const worldMatrix = node.getWorldMatrix();
  worldMatrix.decompose(_scaleScratch, out, _translationScratch);
  return out;
}
