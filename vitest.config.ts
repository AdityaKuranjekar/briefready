import { defineConfig } from "vitest/config";

// Agent skills under .claude carry their own test files; only ours should run.
export default defineConfig({ test: { include: ["src/**/*.test.ts", "bench/**/*.test.ts"] } });
