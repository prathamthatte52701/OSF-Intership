import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '');
  const proxy = { '/api': { target: process.env.OSF_API_ORIGIN || env.OSF_API_ORIGIN || 'http://127.0.0.1:5000', changeOrigin: false } };
  const separatePortal = (req, res, next) => {
    const path = (req.url || '/').split('?')[0];
    const adminApi = path === '/api/admin' || path.startsWith('/api/admin/');
    const publicApi = path.startsWith('/api/') && !adminApi && path !== '/api/health';
    const adminPage = path === '/admin' || path.startsWith('/admin/') || path === '/admin.html';
    const adminSource = path === '/src/admin-main.jsx' || path === '/src/workspace/AdminWorkspace.jsx' || path.startsWith('/src/admin/');
    if (adminApi || adminPage || adminSource) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Not found.' }));
      return;
    }
    next();
  };
  return {
    root: fileURLToPath(new URL('.', import.meta.url)),
    cacheDir: '../node_modules/.vite-public',
    envDir: '..',
    plugins: [{ name: 'separate-osf-portals', configureServer(server) { server.middlewares.use(separatePortal); }, configurePreviewServer(server) { server.middlewares.use(separatePortal); } }],
    build: { outDir: '../dist', emptyOutDir: true, rollupOptions: { input: fileURLToPath(new URL('./index.html', import.meta.url)) } },
    server: { port: 3000, strictPort: true, proxy },
    preview: { port: 3000, strictPort: true, proxy },
  };
});
