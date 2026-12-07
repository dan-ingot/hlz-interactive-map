import { defineConfig } from 'vite';

// Relative base so the build works from any folder (GitHub Pages serves it under /hlz-interactive-map/).
// maplibre-gl is left unbundled in dev so its worker file loads.
// Two pages: the map (index.html) and the featured-trips carousel (carousel.html).
export default defineConfig({
  base: './',
  optimizeDeps: { exclude: ['maplibre-gl'] },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1500,
    rollupOptions: { input: { map: 'index.html', carousel: 'carousel.html' } },
  },
});
