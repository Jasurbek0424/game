import { defineConfig } from 'vite';
export default defineConfig({
  root: 'client', publicDir: '../public',
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 900 },
  server: { host: true, proxy: { '/ws': { target: 'ws://localhost:3000', ws: true }, '/ice': 'http://localhost:3000' } },
});
