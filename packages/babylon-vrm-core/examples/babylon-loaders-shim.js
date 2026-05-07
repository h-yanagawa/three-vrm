// Re-exports Babylon's glTF loader internals from the UMD bundle.
// The HTML must load `babylonjs.loaders.js` (UMD) AFTER `babylon.js`
// via <script>; that bundle augments `window.BABYLON` with the loader
// classes and registers the GLTFFileLoader as a scene-loader plugin.

const B = /** @type {any} */ (globalThis).BABYLON;
if (!B) {
  throw new Error(
    'babylon-loaders-shim.js: window.BABYLON is missing. Load Babylon UMD bundles first.',
  );
}

const GLTF2 = B.GLTF2 ?? {};

export const GLTFFileLoader = B.GLTFFileLoader;
export const GLTFLoader = GLTF2.GLTFLoader;

// In Babylon 8 the registry helpers are exposed on the GLTF2 namespace;
// older builds used the static `RegisterExtension` on GLTFLoader.
export const registerGLTFExtension =
  GLTF2.registerGLTFExtension ??
  ((name, _isGLTFExt, factory) => GLTFLoader.RegisterExtension(name, factory));

export const unregisterGLTFExtension =
  GLTF2.unregisterGLTFExtension ?? ((name) => GLTFLoader.UnregisterExtension(name));
