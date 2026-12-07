import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

// The interface imports the simulation core directly from ../src.
export default defineConfig({
  plugins: [react()],
  server: { fs: { allow: [projectRoot] } },
});
