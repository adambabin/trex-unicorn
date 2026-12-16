import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// "npm run build" makes the normal site in dist/ (for GitHub Pages).
// "npm run artifact" makes one self-contained file in dist-artifact/ that can
// be published as a Claude Artifact for quick testing on a phone.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'artifact' ? [viteSingleFile()] : [],
  build: {
    outDir: mode === 'artifact' ? 'dist-artifact' : 'dist',
    chunkSizeWarningLimit: 3000,
  },
}));
