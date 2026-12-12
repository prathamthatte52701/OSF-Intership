import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const supportRoot = fileURLToPath(new URL('.', import.meta.url));
const repositoryRoot = resolve(supportRoot, '..');

// The panel talks to /api/support only; the health check is the one shared route it may also reach.
function supportOnlyApi() {
  const denyOtherApi = (req, res, next) => {
    const path = (req.url || '/').split('?')[0];
    const supportApi = path === '/api/support' || path.startsWith('/api/support/');
    if (path.startsWith('/api/') && !supportApi && path !== '/api/health') {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Not found.' }));
      return;
    }
    next();
  };
  return {
    name: 'osf-support-origin-api-scope',
    configureServer(server) { server.middlewares.use(denyOtherApi); },
    configurePreviewServer(server) { server.middlewares.use(denyOtherApi); },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repositoryRoot, '');
  const apiOrigin = process.env.OSF_API_ORIGIN || env.OSF_API_ORIGIN || 'http://127.0.0.1:5000';
  // One setting names the panel's origin for the server's origin check and for this dev server's port.
  const port = Number(new URL(process.env.SUPPORT_APP_ORIGIN || env.SUPPORT_APP_ORIGIN || 'http://localhost:4001').port) || 4001;
  return {
    root: supportRoot,
    envDir: repositoryRoot,
    publicDir: resolve(repositoryRoot, 'client/public'),
    cacheDir: resolve(repositoryRoot, 'node_modules/.vite-support'),
    plugins: [supportOnlyApi()],
    server: {
      port,
      strictPort: true,
      proxy: { '/api': { target: apiOrigin, changeOrigin: false } },
    },
    preview: {
      port,
      strictPort: true,
      proxy: { '/api': { target: apiOrigin, changeOrigin: false } },
    },
    build: {
      outDir: resolve(repositoryRoot, 'dist-support'),
      emptyOutDir: true,
      rollupOptions: { input: resolve(supportRoot, 'index.html') },
    },
  };
});
