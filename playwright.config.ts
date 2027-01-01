import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4397';

export default defineConfig({
  testDir: './tests',
  webServer: {
    command: 'npm run preview -- --ignore-lock --host 127.0.0.1 --port 4397',
    url: baseURL,
  },
  use: { baseURL, reducedMotion: 'reduce' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1360, height: 850 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
  ],
});
