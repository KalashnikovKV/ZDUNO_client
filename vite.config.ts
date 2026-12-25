/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Preloads the Latin face of IBM Plex Sans: the browser otherwise finds it only after the CSS
 * arrives, and the first screen is drawn in a fallback font. The file name carries a hash, so it
 * is looked up in the bundle. A <link>, not a script or style: the strict CSP allows it.
 */
function preloadLatinFont(): Plugin {
  return {
    name: 'zduno-preload-latin-font',
    apply: 'build',
    transformIndexHtml(_html, context) {
      const font = Object.keys(context.bundle ?? {}).find((file) =>
        /ibm-plex-sans-latin-wdth-normal-[\w-]+\.woff2$/.test(file),
      );
      if (!font) return [];
      return [
        {
          tag: 'link',
          attrs: { rel: 'preload', href: `/${font}`, as: 'font', type: 'font/woff2', crossorigin: '' },
          injectTo: 'head',
        },
      ];
    },
  };
}

// The API (ZDUNO_server_admin) listens on 3300; the dev server proxies /api to it,
// so the browser talks to one origin, exactly as behind nginx in production.
const api = process.env.ZDUNO_API ?? 'http://127.0.0.1:3300';

export default defineConfig({
  plugins: [react(), tailwindcss(), preloadLatinFont()],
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
