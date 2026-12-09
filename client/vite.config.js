import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '');
  const admin = mode === 'admin';
  const proxy = { '/api': { target: process.env.OSF_API_ORIGIN || env.OSF_API_ORIGIN || 'http://127.0.0.1:5000', changeOrigin: false } };
  const separatePortal = (req, res, next) => {
    const path = (req.url || '/').split('?')[0];
    const adminApi = path === '/api/admin' || path.startsWith('/api/admin/');
    const publicApi = path.startsWith('/api/') && !adminApi && path !== '/api/health';
    const adminPage = path === '/admin' || path.startsWith('/admin/') || path === '/admin.html';
    const adminSource = path === '/src/admin-main.jsx' || path === '/src/workspace/AdminWorkspace.jsx' || path.startsWith('/src/admin/');
    if ((!admin && (adminApi || adminPage || adminSource)) || (admin && publicApi)) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Not found.' }));
      return;
    }
    if (admin && !path.startsWith('/api/') && req.headers.accept?.includes('text/html')) req.url = '/admin.html';
    next();
  };
  return {
    // The public and admin dev servers run together; separate Vite optimizer caches
    // so their first-start cleanup cannot race on node_modules/.vite.
    cacheDir: admin ? './node_modules/.vite-admin' : './node_modules/.vite-public',
    envDir: '..',
    plugins: [{ name: 'separate-osf-portals', configureServer(server) { server.middlewares.use(separatePortal); }, configurePreviewServer(server) { server.middlewares.use(separatePortal); } }],
    build: { outDir: admin ? '../dist-admin' : '../dist', emptyOutDir: true, rollupOptions: { input: fileURLToPath(new URL(admin ? './admin.html' : './index.html', import.meta.url)) } },
    server: { port: admin ? 4000 : 3000, strictPort: true, proxy },
    preview: { port: admin ? 4000 : 3000, strictPort: true, proxy },
  };
});
