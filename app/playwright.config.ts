import { defineConfig, devices } from '@playwright/test'

// Целевые браузеры — Chrome и Edge (D-08); используются установленные в системе.
export default defineConfig({
  testDir: 'e2e',
  webServer: { command: 'npm run dev -- --port 5173', url: 'http://localhost:5173', reuseExistingServer: true },
  use: { baseURL: 'http://localhost:5173', viewport: { width: 1920, height: 1080 } },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'edge', use: { ...devices['Desktop Edge'], channel: 'msedge' } },
  ],
})
