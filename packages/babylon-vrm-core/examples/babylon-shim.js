// Re-exports Babylon's UMD globals as ESM named exports so that
// @h-yanagawa/babylon-vrm-core (built with @babylonjs/core externalised)
// can be loaded in plain HTML pages without a bundler.
//
// The HTML must load Babylon's UMD scripts via <script> BEFORE this
// module is evaluated. Then the import map points
// `@babylonjs/core` and the relevant deep paths at this shim.
//
// Symbols Babylon does NOT expose on its UMD bundle (e.g. TmpVectors,
// VertexBuffer) are intentionally absent here — code that needs them
// must use string literals or its own scratch instances instead.

const B = /** @type {any} */ (globalThis).BABYLON;
if (!B) {
  throw new Error(
    'babylon-shim.js: window.BABYLON is missing. Load Babylon UMD bundles before importing.',
  );
}

// Common Babylon types used by babylon-vrm-core and the demos.
export const Animation = B.Animation;
export const AnimationGroup = B.AnimationGroup;
export const ArcRotateCamera = B.ArcRotateCamera;
export const Color3 = B.Color3;
export const Color4 = B.Color4;
export const DirectionalLight = B.DirectionalLight;
export const Engine = B.Engine;
export const HemisphericLight = B.HemisphericLight;
export const LoadAssetContainerAsync = B.LoadAssetContainerAsync;
export const Matrix = B.Matrix;
export const MeshBuilder = B.MeshBuilder;
export const NullEngine = B.NullEngine;
export const Quaternion = B.Quaternion;
export const RegisterSceneLoaderPlugin = B.RegisterSceneLoaderPlugin;
export const Scene = B.Scene;
export const SceneLoader = B.SceneLoader;
export const StandardMaterial = B.StandardMaterial;
export const Tools = B.Tools;
export const TransformNode = B.TransformNode;
export const Vector2 = B.Vector2;
export const Vector3 = B.Vector3;
export const Vector4 = B.Vector4;
// ShaderMaterial, Effect, PBRMaterial, Material, Mesh, AbstractMesh,
// PointLight, SpotLight, FreeCamera — needed by babylon-vrm-materials-mtoon
// (and other downstream packages) for the custom toon shader path.
export const ShaderMaterial = B.ShaderMaterial;
export const Effect = B.Effect;
export const PBRMaterial = B.PBRMaterial;
export const Material = B.Material;
export const Mesh = B.Mesh;
export const AbstractMesh = B.AbstractMesh;
export const PointLight = B.PointLight;
export const SpotLight = B.SpotLight;
export const FreeCamera = B.FreeCamera;
