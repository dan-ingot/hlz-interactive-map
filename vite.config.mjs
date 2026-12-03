import { defineConfig } from 'vite';

// Relative base so the build works from any folder (GitHub Pages serves it under /hlz-interactive-map/).
// maplibre-gl is left unbundled in dev so its worker file loads.
export default defineConfig({ base: './', optimizeDeps: { exclude: ['maplibre-gl'] }, build: { outDir: 'dist', chunkSizeWarningLimit: 1500 } });
