import { createReadStream, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import solid from '@solidjs/vite-plugin';

/**
 * Serve app/local/ at /local/ in the dev server only: instruments built from
 * MainStage's samples by `pnpm import-mainstage`, which Apple's license lets
 * you play but not redistribute. Outside public/, so no build ever contains them.
 */
function localInstruments(): Plugin {
  const root = resolve(__dirname, 'local');
  const types: Record<string, string> = { '.json': 'application/json', '.wasm': 'application/wasm', '.wav': 'audio/wav' };
  return {
    name: 'local-instruments',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/local', (req, res, next) => {
        const path = resolve(join(root, decodeURIComponent((req.url ?? '').split('?')[0])));
        const type = types[extname(path)];
        if (!path.startsWith(root + sep) || !type) return next();
        try {
          const { size } = statSync(path);
          res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Cache-Control': 'no-cache' });
          createReadStream(path).pipe(res);
        } catch {
          res.statusCode = 404;
          res.end();
        }
      });
    },
  };
}

// which version this is, shown under the chord panel; only a deploy from GitHub has one
const { GITHUB_SHA, GITHUB_REPOSITORY } = process.env;
const version = GITHUB_SHA
  ? { commit: GITHUB_SHA.slice(0, 7), url: `https://github.com/${GITHUB_REPOSITORY}/commit/${GITHUB_SHA}`, built: new Date().toISOString() }
  : null;

export default defineConfig({
  define: { __VERSION__: JSON.stringify(version) },
  plugins: [localInstruments(), solid({ start: true, diagnostics: true })],
  optimizeDeps: {
    // share one copy of the ui-sdk core between the app and @ui-sdk/solid in dev
    exclude: ['@ui-sdk/core'],
  },
  server: {
    port: 3000,
  },
  build: {
    target: 'esnext',
    assetsInlineLimit: 0,
  },
});
