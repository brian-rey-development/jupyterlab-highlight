/**
 * Configuration for Playwright using default from @jupyterlab/galata
 */
const baseConfig = require('@jupyterlab/galata/lib/playwright-config');

module.exports = {
  ...baseConfig,
  testDir: './tests',
  timeout: 120 * 1000,
  workers: process.env.CI ? 2 : 3,
  reporter: [[process.env.CI ? 'github' : 'list'], ['html', { open: 'never' }]],
  webServer: {
    command: 'pnpm start',
    url: 'http://localhost:8888/lab',
    timeout: 120 * 1000,
    reuseExistingServer: !process.env.CI
  }
};
