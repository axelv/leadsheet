import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';

export default defineConfig({
  plugins: [solid({ start: true, diagnostics: true })],
  optimizeDeps: {
    // share one copy of the ui-sdk core between the app and @ui-sdk/solid in dev
    exclude: ['@ui-sdk/core'],
  },
  server: {
    port: 3000,
  },
  build: {
    target: 'esnext',
    assetsInlineLimit: 0,
  },
});
