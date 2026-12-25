/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The API (ZDUNO_server_admin) listens on 3300; the dev server proxies /api to it,
// so the browser talks to one origin, exactly as behind nginx in production.
const api = process.env.ZDUNO_API ?? 'http://127.0.0.1:3300';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: api, changeOrigin: false } },
  },
  preview: {
    port: 4173,
    proxy: { '/api': { target: api, changeOrigin: false } },
  },
  build: {
    // Maps for local debugging, without a sourceMappingURL in the bundle; the Docker image
    // drops them, so production does not serve the whole source.
    sourcemap: 'hidden',
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['test/setup.ts'],
    include: ['test/**/*.test.{ts,tsx}'],
    css: false,
  },
});
