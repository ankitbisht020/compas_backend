import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Each test file boots its own in-memory Postgres; give the first boot room.
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
