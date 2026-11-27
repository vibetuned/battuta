import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node", // the key model is pure — no DOM needed
    include: ["test/**/*.test.ts"],
    // the commands the App loads after startup are in place before a test runs (test/setup.ts)
    setupFiles: ["test/setup.ts"],
  },
});
