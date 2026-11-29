import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Built files are served by the agent-core server (http://127.0.0.1:4317). In dev, the API is proxied.
export default defineConfig({
  plugins: [react()],
  base: '/',
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:4317' } },
});
