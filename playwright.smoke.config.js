import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './smoke',
  workers: 1,
  retries: 0,
  timeout: 90_000,
  use: { channel: 'msedge', trace: 'off', screenshot: 'off', video: 'off' },
});
