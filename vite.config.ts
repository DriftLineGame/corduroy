import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(pkg.version.replace(/\.0$/, '')) },
  build: { target: 'es2022', chunkSizeWarningLimit: 3000 },
});
