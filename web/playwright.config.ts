import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: 'http://127.0.0.1:5189',
    viewport: { width: 393, height: 852 },
    ...(process.env.READER_BROWSER === 'webkit'
      ? { browserName: 'webkit' as const, isMobile: true, hasTouch: true }
      : { channel: 'chrome' }),
  },
  webServer: {
    command:
      'dotnet run --no-launch-profile --project ../tests/ApiFixture/Fixture.csproj',
    url: 'http://127.0.0.1:5189/api/session',
    reuseExistingServer: false,
    timeout: 90000,
  },
})
