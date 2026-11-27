import { defineConfig } from '@playwright/test';

/**
 * The page in a real browser, headless, on this machine's own GPU: see smoke/.
 * Playwright's bundled Chromium (153) is too old for HTML-in-Canvas, so the tests drive the installed Google
 * Chrome (158) by `channel: 'chrome'`. Chrome updates itself, so a result answers for the Chrome of the day.
 */
const PORT = 5182;

export default defineConfig({
  testDir: 'smoke',
  outputDir: 'test-results',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  // the pictures the look tests are held to, kept by name in smoke/screens; they are this machine's GPU
  snapshotPathTemplate: 'smoke/screens/{arg}{ext}',
  use: {
    baseURL: `http://localhost:${PORT}`,
    browserName: 'chromium',
    channel: 'chrome',
    headless: true,
    launchOptions: { args: ['--enable-unsafe-webgpu'] },
    viewport: { width: 1280, height: 800 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
