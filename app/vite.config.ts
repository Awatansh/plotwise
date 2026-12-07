import { defineConfig } from 'vite';

// Relative base so the build works on any static host path (GitHub Pages project URL, Vercel, Netlify).
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 2000 } });
