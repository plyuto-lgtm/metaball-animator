import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  base: '/metaballer/',
  plugins: [preact()],
  server: {
    port: 5173,
  },
});
