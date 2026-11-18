import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  plugins: [react()],
  // App version shown in the window title (see src/version.ts).
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Relative asset paths: the web version works from any folder of a web server.
  base: './',
  // Keep Rust errors visible when running inside `tauri dev`.
  clearScreen: false,
  server: {
    port: 5173,
    // The desktop app expects the dev server on this exact port (src-tauri/tauri.conf.json).
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
});
