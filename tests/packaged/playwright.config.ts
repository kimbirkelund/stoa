import { defineConfig } from '@playwright/test'

// The smoke test of the packaged app (see docs/testing.md). `./build.ps1 -DoTest -Kinds Packaged`
// packages the app and then runs this.
export default defineConfig({
  testDir: '.',
  outputDir: '../../test-results/packaged',
  // It starts a shell and waits for it several times.
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: 'list',
  workers: 1
})
