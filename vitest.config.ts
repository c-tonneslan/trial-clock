import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    // Pin a zone with daylight saving so the reminder-time tests cross a real DST change.
    env: { TZ: 'America/New_York' },
  },
});
