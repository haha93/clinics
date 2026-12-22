import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { demoLogin } from './demo-login.ts';

export default defineConfig({
  plugins: [react(), tailwindcss(), demoLogin()],
  envDir: '../..',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Keycloak and the API only accept this origin, so fail rather than move to another port.
  server: { port: 5173, strictPort: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Tests always run against the in-memory GraphQL mock, never a real API or Keycloak.
    env: { VITE_USE_MOCKS: 'true' },
  },
});
