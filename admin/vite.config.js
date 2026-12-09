import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const adminRoot = fileURLToPath(new URL('.', import.meta.url));
const repositoryRoot = resolve(adminRoot, '..');

function adminOnlyApi() {
  const denyPublicApi = (req, res, next) => {
    const path = (req.url || '/').split('?')[0];
    const adminApi = path === '/api/admin' || path.startsWith('/api/admin/');
    if (path.startsWith('/api/') && !adminApi && path !== '/api/health') {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Not found.' }));
      return;
    }
    next();
  };
  return {
    name: 'osf-admin-origin-api-scope',
    configureServer(server) { server.middlewares.use(denyPublicApi); },
    configurePreviewServer(server) { server.middlewares.use(denyPublicApi); },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repositoryRoot, '');
  const apiOrigin = process.env.OSF_API_ORIGIN || env.OSF_API_ORIGIN || 'http://127.0.0.1:5000';
  return {
    root: adminRoot,
    envDir: repositoryRoot,
    publicDir: resolve(repositoryRoot, 'client/public'),
    cacheDir: resolve(repositoryRoot, 'node_modules/.vite-admin'),
    plugins: [adminOnlyApi()],
    server: {
      port: 4000,
      strictPort: true,
      proxy: { '/api': { target: apiOrigin, changeOrigin: false } },
    },
    preview: {
      port: 4000,
      strictPort: true,
      proxy: { '/api': { target: apiOrigin, changeOrigin: false } },
    },
    build: {
      outDir: resolve(repositoryRoot, 'dist-admin'),
      emptyOutDir: true,
      rollupOptions: { input: resolve(adminRoot, 'index.html') },
    },
  };
});
