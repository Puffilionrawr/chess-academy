import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}'],
        globIgnores: ['**/og-card.png'],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/(unpkg\.com|cdn\.jsdelivr\.net)\/.*stockfish.*\.wasm/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'karsa-stockfish-cdn-wasm-v1',
              expiration: {
                maxEntries: 3,
                maxAgeSeconds: 60 * 60 * 24 * 60,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('src/data/ecoBookData.json')) return 'data-eco-book';
          if (id.includes('node_modules/three')) return 'vendor-three';
          if (id.includes('node_modules/mp4-muxer')) return 'vendor-mp4';
          if (id.includes('node_modules/@google/genai')) return 'vendor-genai';
          if (id.includes('node_modules/chess.js')) return 'vendor-chess';
          if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
          if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
});
