import { defineConfig, devices } from "@playwright/test";

/**
 * Browser journeys. They need a running app: `npm run local` in ../scripts, then `npm run dev` here.
 * E2E_URL points them somewhere else, such as the live site. That also needs CHAIN=bsc-testnet.
 */
const LIVE = process.env.CHAIN === "bsc-testnet"; // real encryption takes seconds where the local chain takes none
export default defineConfig({
  testDir: "./e2e",
  timeout: LIVE ? 420_000 : 120_000,
  expect: { timeout: LIVE ? 90_000 : 20_000 },
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_URL || "http://localhost:3010",
    channel: "chrome",
    viewport: { width: 1440, height: 900 },
    actionTimeout: 20_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1440, height: 900 } } }],
});
