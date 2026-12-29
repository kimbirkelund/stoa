import { defineConfig } from '@playwright/test'

// The app with the example plugin (see docs/testing.md). `./build.ps1 -DoTest -Kinds Example` builds
// the plugin outside the repository and then runs this.
export default defineConfig({
  testDir: '.',
  outputDir: '../../test-results/example',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: 'list',
  workers: 1
})
