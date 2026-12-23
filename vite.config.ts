import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Browser-first build. The dev server is loopback-only for the phone environment;
// a deployed/laptop build uses relative asset paths and reaches the OpenCode server
// through the user-configured profile URL (never a hardcoded host).
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
