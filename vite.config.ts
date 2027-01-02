import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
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
