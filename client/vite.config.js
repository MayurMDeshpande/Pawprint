import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Local development only: forward /api calls to the Express server.
    // In production, nginx does this job instead.
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
