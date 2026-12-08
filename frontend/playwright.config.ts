import { defineConfig } from "@playwright/test";
import { apiOrigin, authSecret, webOrigin } from "./e2e/settings";

export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL: webOrigin,
    launchOptions: { executablePath: process.env.VISIONBOT_QA_BROWSER },
  },
  webServer: [
    {
      command: "node e2e/backend.mjs",
      url: `${apiOrigin}/health`,
    },
    {
      command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
      url: `${webOrigin}/login`,
      timeout: 90_000,
      env: {
        AUTH_URL: webOrigin,
        AUTH_SECRET: authSecret,
        AUTH_DISCORD_ID: "90071992547409939",
        AUTH_DISCORD_SECRET: "fake-client-secret-for-qa",
        INTERNAL_API_URL: apiOrigin,
        NEXT_PUBLIC_API_URL: apiOrigin,
        NEXT_PUBLIC_WS_URL: apiOrigin.replace("http", "ws"),
        NEXT_TELEMETRY_DISABLED: "1",
      },
    },
  ],
});
