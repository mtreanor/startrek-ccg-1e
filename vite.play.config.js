import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The game's own site (play/), served by server/index.mjs on Render. The collection
// site in src/ is separate: vite.config.js, on GitHub Pages.
const server = `http://localhost:${process.env.GAME_PORT || 5280}`;
export default defineConfig({
  root: 'play',
  base: '/',
  publicDir: '../public',
  // The server sends public/ itself, so the card pictures aren't copied.
  build: { outDir: '../dist-play', emptyOutDir: true, copyPublicDir: false },
  server: { port: 5180, proxy: { '/api': server, '/ws': { target: server, ws: true } }, fs: { allow: ['..'] } },
  plugins: [react()],
});
