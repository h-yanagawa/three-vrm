// One-stop import for everything VRM-related on Babylon.js.
// Re-exports come first; the umbrella's own `loadVrmAsync` shadows
// the one from `babylon-vrm-core` so that UV animation, outline mesh
// cloning, and any other "needs more than core" wiring kicks in by
// default for users who imported from the umbrella.

export * from '@h-yanagawa/babylon-vrm-core';
export * from '@h-yanagawa/babylon-vrm-animation';
export * from '@h-yanagawa/babylon-vrm-node-constraint';
export * from '@h-yanagawa/babylon-vrm-springbone';
export * from '@h-yanagawa/babylon-vrm-materials-mtoon';
export * from '@h-yanagawa/babylon-vrm-materials-hdr-emissive-multiplier';
export * from '@h-yanagawa/babylon-vrm-materials-v0compat';

export { registerAllVRMLoaderExtensions } from './registerAll';
export { loadVrmAsync } from './loadVrmAsync';
