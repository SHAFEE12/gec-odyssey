import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Keeps raw source assets in public/ for local development, tests, and re-optimization
 * scripts while excluding superseded duplicates from the production dist/ bundle.
 */
function excludeDuplicateAssetsFromDist(): Plugin {
  const duplicatePaths = [
    'assets/models/model.glb',
    ...Array.from({ length: 18 }, (_, i) => `assets/models/model (${i + 1}).glb`),
    'assets/models/huffy_del_lusso.glb',
    'assets/models/sports_bike.glb',
    'assets/models/jeep_wrangler_sport_s_1941_2025.glb',
    'assets/models/vehicles/sports_car.glb',
    'assets/models/1979_chevrolet_camaro_z28.glb',
    'assets/models/ducati_xdiavel_s.glb',
    'assets/models/lod/huffy_del_lusso.glb',
    'assets/models/lod/jeep_wrangler.glb',
    'assets/audio/music/drowningfizh-boss-fight-ahh-music-490611 (1).mp3',
    'assets/audio/campus_exploration1.mp3',
  ];

  return {
    name: 'exclude-duplicate-assets-from-dist',
    apply: 'build',
    closeBundle() {
      const distRoot = path.resolve('dist');
      for (const rel of duplicatePaths) {
        const target = path.join(distRoot, rel);
        if (fs.existsSync(target)) {
          fs.rmSync(target, { force: true });
        }
      }
      // Clean up empty vehicles/ directory if empty
      const vehDir = path.join(distRoot, 'assets/models/vehicles');
      if (fs.existsSync(vehDir) && fs.readdirSync(vehDir).length === 0) {
        fs.rmdirSync(vehDir);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), excludeDuplicateAssetsFromDist()],
  optimizeDeps: {
    exclude: ['@dimforge/rapier3d-compat'],
  },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'zustand'],
          'vendor-three': ['three'],
          'vendor-r3f': ['@react-three/fiber', '@react-three/drei', '@react-three/rapier'],
          'vendor-rapier': ['@dimforge/rapier3d-compat'],
        },
      },
    },
  },
});
