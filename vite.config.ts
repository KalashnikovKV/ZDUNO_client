/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Preloads the Latin face of Rubik: the browser otherwise finds it only after the CSS
 * arrives, and the first screen is drawn in a fallback font. The file name carries a hash, so it
 * is looked up in the bundle. A <link>, not a script or style: the strict CSP allows it.
 */
function preloadLatinFont(): Plugin {
  let base = '/';
  return {
    name: 'zduno-preload-latin-font',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml(_html, context) {
      const font = Object.keys(context.bundle ?? {}).find((file) =>
        /rubik-latin-wght-normal-[\w-]+\.woff2$/.test(file),
      );
      if (!font) return [];
      return [
        {
          tag: 'link',
          attrs: { rel: 'preload', href: `${base}${font}`, as: 'font', type: 'font/woff2', crossorigin: '' },
          injectTo: 'head',
        },
      ];
    },
  };
}

/** Where GitHub Pages serves the demo. */
const DEMO_URL = new URL('https://kalashnikovkv.github.io/ZDUNO_client/');

/**
 * The demo for GitHub Pages (`--mode demo`): starts from demo/main.tsx, which answers the app's
 * requests in the page. Pages sends no headers of ours, so the CSP goes into the document; and it
 * knows no routes, so its 404 page is the app itself.
 */
function demoSite(): Plugin {
  return {
    name: 'zduno-demo-site',
    transformIndexHtml: {
      order: 'pre',
      handler: (html, { server }) => ({
        html: html
          .replace('/src/main.tsx', '/demo/main.tsx')
          .replaceAll('content="/og-image.png"', `content="${DEMO_URL.href}og-image.png"`),
        tags: server
          ? []
          : [
              {
                tag: 'meta',
                attrs: {
                  'http-equiv': 'Content-Security-Policy',
                  // As in nginx/security-headers.conf, except that the demo has nowhere to connect to.
                  content:
                    "default-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
                },
                injectTo: 'head-prepend',
              },
            ],
      }),
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const index = bundle['index.html'];
        if (index?.type === 'asset')
          this.emitFile({ type: 'asset', fileName: '404.html', source: index.source });
      },
    },
  };
}

// The API (ZDUNO_server_admin) listens on 3300; the dev server proxies /api to it,
// so the browser talks to one origin, exactly as behind nginx in production.
const api = process.env.ZDUNO_API ?? 'http://127.0.0.1:3300';

export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? DEMO_URL.pathname : '/',
  plugins: [react(), tailwindcss(), preloadLatinFont(), mode === 'demo' && demoSite()],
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
    sourcemap: mode === 'demo' ? false : 'hidden',
    outDir: mode === 'demo' ? 'dist-demo' : 'dist',
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['test/setup.ts'],
    include: ['test/**/*.test.{ts,tsx}'],
    css: false,
  },
}));
