import type { Quaternion } from '@babylonjs/core';
import { expect } from 'vitest';

interface CustomMatchers<R = unknown> {
  toBeCloseToQuaternion(expected: Quaternion, precision?: number): R;
}

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Matchers<T = any> extends CustomMatchers<T> {}
}

function quatToString(q: Quaternion): string {
  return `Quaternion(${q.x.toFixed(3)}, ${q.y.toFixed(3)}, ${q.z.toFixed(3)}; ${q.w.toFixed(3)})`;
}

expect.extend({
  toBeCloseToQuaternion(received: Quaternion, expected: Quaternion, precision = 2) {
    const expectedDiff = Math.pow(10.0, -precision) / 2;

    const dot = received.x * expected.x + received.y * expected.y + received.z * expected.z + received.w * expected.w;
    const diff = 1.0 - Math.abs(dot);

    if (expectedDiff < diff) {
      return {
        pass: false,
        message: () => `The received quaternion doesn't match the expected quaternion:
    expected ${quatToString(expected)}, received ${quatToString(received)}`,
      };
    } else {
      return {
        pass: true,
        message: () => 'The received quaternion approximately matches the expected quaternion',
      };
    }
  },
});
