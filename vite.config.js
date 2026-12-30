import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The site lives at https://mtreanor.com/startrek-ccg-1e/, each person at
// /startrek-ccg-1e/<name>/ (scripts/person-pages.mjs makes those pages).
export default defineConfig({
  base: '/startrek-ccg-1e/',
  plugins: [react()],
});
