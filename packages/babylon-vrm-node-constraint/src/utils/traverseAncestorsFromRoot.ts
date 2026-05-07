import type { TransformNode } from '@babylonjs/core';

/**
 * Walks `node` and all of its ancestors, invoking `callback` from
 * the root down to the node itself. Babylon counterpart of three-vrm's
 * `traverseAncestorsFromRoot`.
 */
export function traverseAncestorsFromRoot(node: TransformNode, callback: (n: TransformNode) => void): void {
  const ancestors: TransformNode[] = [node];
  let head = node.parent;
  while (head != null && (head as TransformNode).getWorldMatrix != null) {
    ancestors.unshift(head as TransformNode);
    head = (head as TransformNode).parent;
  }
  for (const a of ancestors) callback(a);
}
