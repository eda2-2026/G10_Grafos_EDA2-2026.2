import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

// A interface importa o núcleo de simulação diretamente de ../src.
export default defineConfig({
  plugins: [react()],
  server: { fs: { allow: [projectRoot] } },
});
