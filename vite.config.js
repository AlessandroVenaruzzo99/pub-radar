import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILES = ['venues.json', 'workspace.sample.json', 'verification_report.json'];

function bundleDataPlugin() {
  return {
    name: 'pubradar-bundle-data',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || !req.url.startsWith('/data/')) return next();
        const fileName = path.basename(req.url.split('?')[0]);
        if (!DATA_FILES.includes(fileName)) return next();
        const src = path.join(__dirname, 'data', fileName);
        if (!fs.existsSync(src)) return next();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        fs.createReadStream(src).pipe(res);
      });
    },
    closeBundle() {
      const distData = path.join(__dirname, 'dist', 'data');
      fs.mkdirSync(distData, { recursive: true });
      for (const fileName of DATA_FILES) {
        const src = path.join(__dirname, 'data', fileName);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(distData, fileName));
        }
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [bundleDataPlugin()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsDir: 'assets',
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4173',
    },
  },
});
