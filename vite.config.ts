import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'react-vendor';
          }
          if (id.includes('@codemirror') || id.includes('@lezer')) {
            return 'codemirror';
          }
          if (id.includes('avr8js') || id.includes('rp2040js')) {
            return 'sim-mcus';
          }
          if (id.replace(/\\/g, '/').includes('/src/catalog/')) {
            return 'catalog';
          }
          if (id.replace(/\\/g, '/').includes('/src/templates/')) {
            return 'templates';
          }
        },
      },
    },
  },
});
