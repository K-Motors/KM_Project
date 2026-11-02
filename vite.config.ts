import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Keep Rust errors visible when running inside `tauri dev`.
  clearScreen: false,
  server: {
    port: 5173,
    // The desktop app expects the dev server on this exact port (src-tauri/tauri.conf.json).
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
});
