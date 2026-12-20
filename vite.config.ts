import { defineConfig } from 'vitest/config';

export default defineConfig({
  // relative paths: the build is served from a sub folder inside an iframe
  base: './',
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1000 },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  test: { include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'] },
});
