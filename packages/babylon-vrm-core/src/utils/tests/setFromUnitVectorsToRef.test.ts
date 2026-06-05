import { Quaternion, Vector3 } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import '../../tests/matchers/toBeCloseToVector3';
import { setFromUnitVectorsToRef } from '../setFromUnitVectorsToRef';

function rotate(v: Vector3, q: Quaternion): Vector3 {
  const out = new Vector3();
  v.rotateByQuaternionToRef(q, out);
  return out;
}

describe('setFromUnitVectorsToRef', () => {
  it('produces the identity rotation for identical inputs', () => {
    const q = new Quaternion();
    setFromUnitVectorsToRef(Vector3.Up(), Vector3.Up(), q);
    expect(rotate(Vector3.Up(), q)).toBeCloseToVector3(Vector3.Up());
  });

  it('rotates `from` onto `to` for orthogonal inputs', () => {
    const from = new Vector3(1, 0, 0);
    const to = new Vector3(0, 1, 0);
    const q = new Quaternion();
    setFromUnitVectorsToRef(from, to, q);
    expect(rotate(from, q)).toBeCloseToVector3(to);
  });

  it('handles anti-parallel inputs without producing NaN', () => {
    const from = new Vector3(1, 0, 0);
    const to = new Vector3(-1, 0, 0);
    const q = new Quaternion();
    setFromUnitVectorsToRef(from, to, q);
    const rotated = rotate(from, q);
    expect(Number.isFinite(rotated.x)).toBe(true);
    expect(rotated).toBeCloseToVector3(to);
  });

  it('rotates `from` onto `to` for an arbitrary pair', () => {
    const from = new Vector3(0.6, 0.8, 0).normalize();
    const to = new Vector3(0.0, 0.5, 0.866).normalize();
    const q = new Quaternion();
    setFromUnitVectorsToRef(from, to, q);
    expect(rotate(from, q)).toBeCloseToVector3(to);
  });
});
