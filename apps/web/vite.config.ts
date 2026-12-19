import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  envDir: '../..',
  // Keycloak and the API only accept this origin, so fail rather than move to another port.
  server: { port: 5173, strictPort: true },
});
