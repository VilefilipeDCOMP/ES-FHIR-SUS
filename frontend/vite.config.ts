import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    fs: {
      allow: [
        '.',
        '../fhirsus/src/main/resources/mapeamento-mvp-sintetico.json',
        '../fhirsus/src/main/resources/exemplos-mapeamento-mvp.json',
      ],
    },
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
});
