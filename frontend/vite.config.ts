import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const PROJECT_ROOT = path.resolve(__dirname, '..');
const DATA_CSV_PATH = path.join(PROJECT_ROOT, 'data.csv');

function readOnlyDatasetPlugin(): Plugin {
  return {
    name: 'oceandelay-readonly-dataset',
    configureServer(server) {
      server.middlewares.use('/local-data.csv', (_req, res) => {
        if (!fs.existsSync(DATA_CSV_PATH)) {
          res.statusCode = 404;
          res.end('data.csv not found');
          return;
        }
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        fs.createReadStream(DATA_CSV_PATH).pipe(res);
      });
    },
  };
}

const apiTarget = process.env.OCEANDELAY_API_URL || 'http://127.0.0.1:8000';

export default defineConfig({
  plugins: [react(), tailwindcss(), readOnlyDatasetPlugin()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
        rewrite: (reqPath) => reqPath.replace(/^\/api/, ''),
      },
    },
  },
});
