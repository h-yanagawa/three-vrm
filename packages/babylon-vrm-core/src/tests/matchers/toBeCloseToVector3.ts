import type { Vector3 } from '@babylonjs/core';
import { expect } from 'vitest';

interface CustomMatchers<R = unknown> {
  toBeCloseToVector3(expected: Vector3, precision?: number): R;
}

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Matchers<T = any> extends CustomMatchers<T> {}
}

function vecToString(v: Vector3): string {
  return `Vector3(${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)})`;
}

expect.extend({
  toBeCloseToVector3(received: Vector3, expected: Vector3, precision = 2) {
    const expectedDiff = Math.pow(10.0, -precision) / 2;

    const diff = Math.max(
      Math.abs(received.x - expected.x),
      Math.abs(received.y - expected.y),
      Math.abs(received.z - expected.z),
    );

    if (expectedDiff < diff) {
      return {
        pass: false,
        message: () => `The received vector doesn't match the expected vector:
    expected ${vecToString(expected)}, received ${vecToString(received)}`,
      };
    } else {
      return {
        pass: true,
        message: () => 'The received vector approximately matches the expected vector',
      };
    }
  },
});
