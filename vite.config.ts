import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // The public site can be served from the project's subdirectory.
  base: './',
  plugins: [
    tailwindcss(),
  ],
  server: {
    port: 3000,
    host: true,
  },
  build: {
    target: 'esnext',
    outDir: 'dist',
    sourcemap: true,
  },
  test: {
    environment: 'happy-dom',
  },
});
