import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    // Workspace seeds carry their own node --test suites; they are staged into trigger-eval
    // workspaces, never run here.
    exclude: ["**/node_modules/**", "**/.git/**", "**/.local/**", "**/evals/seeds/**"],
    setupFiles: ["tests/temp-root.ts"],
    // Workers reuse imported modules across files. Fake dependencies per test instead of using vi.mock.
    isolate: false,
    // The suites that drive shell scripts and git run their tests concurrently, so a test that
    // takes half a second alone can take several while every core spawns processes.
    testTimeout: 30_000,
  },
});
