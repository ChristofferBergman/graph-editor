import { defineConfig } from '@playwright/test';
import browserConfig from './playwright.config';

const basePath = process.env.GRAPH_EDITOR_BASE_PATH || '/graph-editor/';
const prebuilt = process.env.GRAPH_EDITOR_PAGES_PREBUILT === '1';

/** Exercise the normal production artifact at a GitHub Pages project path. */
export default defineConfig({
  ...browserConfig,
  testDir: './tests/pages',
  outputDir: './test-results/pages',
  use: { ...browserConfig.use, baseURL: `http://127.0.0.1:4174${basePath}` },
  webServer: {
    command: `${prebuilt ? '' : 'npm run build && '}npm run preview -- --port 4174 --strictPort`,
    env: { GRAPH_EDITOR_BASE_PATH: basePath },
    url: `http://127.0.0.1:4174${basePath}`,
    reuseExistingServer: false,
  },
});
