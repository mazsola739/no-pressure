import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base so the build can be uploaded to itch.io as-is.
export default defineConfig({
  base: './',
  plugins: [react()],
});
