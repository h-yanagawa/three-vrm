import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import fs from 'node:fs/promises';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../..');

// Resolve `@h-yanagawa/*` workspace packages to their `src/index.ts`
// so editing source rebuilds via Vite HMR — no `pnpm build` step in
// the loop. Same for `@pixiv/*` (three-vrm umbrella + sub-packages).
function workspaceAlias(scope, names, target) {
  return names.flatMap((name) => [
    {
      find: `${scope}/${name}`,
      replacement: resolve(repoRoot, 'packages', name, target),
    },
  ]);
}

// Babylon-side packages: our own port, point at `src/index.ts` for HMR.
const babylonAliases = workspaceAlias(
  '@h-yanagawa',
  [
    'babylon-vrm',
    'babylon-vrm-core',
    'babylon-vrm-animation',
    'babylon-vrm-node-constraint',
    'babylon-vrm-springbone',
    'babylon-vrm-materials-mtoon',
    'babylon-vrm-materials-hdr-emissive-multiplier',
    'babylon-vrm-materials-v0compat',
  ],
  'src/index.ts',
);

// Three-side packages: third-party (upstream pixiv) — point at the
// pre-built ESM bundle. Going through `src/` here trips Vite's
// strict TS-isolated-modules check on `export { VRMHumanBone }` of
// what's actually a type-only interface in the upstream source.
// The bundle has the type stripping resolved already.
const threeAliases = workspaceAlias(
  '@pixiv',
  [
    'three-vrm',
    'three-vrm-core',
    'three-vrm-animation',
    'three-vrm-node-constraint',
    'three-vrm-springbone',
    'three-vrm-materials-mtoon',
    'three-vrm-materials-hdr-emissive-multiplier',
    'three-vrm-materials-v0compat',
  ],
  // `lib/<name>.module.js` is the ESM build emitted by esbuild.
  'lib',
).map((alias) => {
  const pkgName = alias.find.replace('@pixiv/', '');
  return {
    find: alias.find,
    replacement: resolve(repoRoot, 'packages', pkgName, 'lib', `${pkgName}.module.js`),
  };
});

// Serve VRM/VRMA model files from the workspace's animation example
// dir under `/models/<file>` and the vrm-c specification submodule
// under `/spec-samples/<sample>/...`. Demos use these short paths
// instead of long `../../../packages/...` relatives so Vite's
// example-dir root doesn't trip on them.
const modelsAlias = {
  name: 'demo-asset-aliases',
  configureServer(server) {
    const aliases = [
      ['/models/', resolve(repoRoot, 'packages/three-vrm-animation/examples/models')],
      ['/spec-samples/', resolve(repoRoot, 'third_party/vrm-specification/samples')],
    ];
    server.middlewares.use(async (req, res, next) => {
      for (const [prefix, root] of aliases) {
        if (req.url && req.url.startsWith(prefix)) {
          const tail = req.url.slice(prefix.length).split('?')[0];
          const file = resolve(root, tail);
          try {
            const data = await fs.readFile(file);
            const ext = file.split('.').pop();
            const mime =
              ext === 'vrm' || ext === 'vrma' || ext === 'glb'
                ? 'model/gltf-binary'
                : 'application/octet-stream';
            res.setHeader('content-type', mime);
            res.end(data);
            return;
          } catch {
            res.statusCode = 404;
            res.end('not found');
            return;
          }
        }
      }
      next();
    });
  },
};

// Treat `.fx` shader files as raw text (the production build does
// the same via esbuild's `.fx → text` loader configured in
// `bin/build.mjs`).
const shaderTextPlugin = {
  name: 'shader-text-loader',
  enforce: 'pre',
  async load(id) {
    const path = id.split('?')[0];
    if (/\.(fx|vert|frag)$/.test(path)) {
      const src = await fs.readFile(path, 'utf8');
      return `export default ${JSON.stringify(src)};`;
    }
    return null;
  },
  // On disk-change of a shader file, invalidate the module graph so
  // the next request re-runs `load` against fresh disk contents and
  // HMR pushes the new module to the page.
  handleHotUpdate({ file, server, modules }) {
    if (!/\.(fx|vert|frag)$/.test(file)) return;
    const mod = server.moduleGraph.getModuleById(file) ?? modules?.[0];
    if (mod != null) {
      server.moduleGraph.invalidateModule(mod);
      return [mod];
    }
    return undefined;
  },
};

export default defineConfig({
  root: here,
  server: {
    port: 8765,
    // Allow access to files outside the example dir (we read VRMs
    // from `third_party/` and `packages/three-vrm-animation/` ).
    fs: { allow: [repoRoot] },
  },
  resolve: {
    alias: [...babylonAliases, ...threeAliases],
  },
  plugins: [modelsAlias, shaderTextPlugin],
});
