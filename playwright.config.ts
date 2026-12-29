import { defineConfig, devices } from "@playwright/test";

const database = process.env["TEST_DATABASE_URL"];

/** The demo is always tested. The real server is tested too when there is a database to use. */
export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env["CI"],
  retries: process.env["CI"] ? 1 : 0,
  workers: 2,
  reporter: process.env["CI"] ? [["github"], ["html", { open: "never" }]] : "list",
  use: { trace: "retain-on-failure" },
  projects: [
    {
      name: "demo",
      testMatch: "demo.spec.ts",
      use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4181" },
    },
    {
      name: "demo on a phone",
      testMatch: "demo.spec.ts",
      use: { ...devices["Pixel 7"], baseURL: "http://localhost:4181" },
    },
    ...(database
      ? [
          {
            name: "server",
            testMatch: "server.spec.ts",
            use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:3100" },
          },
        ]
      : []),
  ],
  webServer: [
    {
      command: "npm run build:demo && npx vite preview web --outDir dist-demo --port 4181",
      url: "http://localhost:4181",
    },
    ...(database
      ? [
          {
            command: "npm run build && npm start",
            url: "http://localhost:3100/healthz",
            env: { DATABASE_URL: database, PORT: "3100", SECURE_COOKIES: "false" },
          },
        ]
      : []),
  ],
});
