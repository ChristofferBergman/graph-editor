import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig(({ mode }) => ({
  base: process.env.GRAPH_EDITOR_BASE_PATH || '/',
  plugins: [react()],
  build: mode === 'browser-test' ? { outDir: 'dist-browser-tests', rolldownOptions: { input: {
    main: resolve('index.html'), queryFixture: resolve('tests/browser/fixtures/query.html'),
  } } } : undefined,
  test: { include: ['src/**/*.test.{ts,tsx}'] },
}));
