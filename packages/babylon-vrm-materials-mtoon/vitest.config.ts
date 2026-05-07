import { defineConfig } from 'vitest/config';
import { readFileSync } from 'node:fs';

// Treat MToon shader sources (`.fx` / `.vert` / `.frag`) as raw text
// when imported from TS — matches how esbuild bundles them in the
// production build (configured in `bin/build.mjs`).
const shaderTextPlugin = {
  name: 'shader-text-loader',
  enforce: 'pre' as const,
  load(id: string): string | null {
    const path = id.split('?')[0]!;
    if (/\.(fx|vert|frag)$/.test(path)) {
      const src = readFileSync(path, 'utf8');
      return `export default ${JSON.stringify(src)};`;
    }
    return null;
  },
};

export default defineConfig({
  plugins: [shaderTextPlugin],
});
