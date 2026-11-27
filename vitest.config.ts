import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    // A test is timed out only so that one which never ends is caught, not to hold speed: the perf spec holds that.
    testTimeout: 30_000,
  },
});
