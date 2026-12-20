import path from "path";
import { defineConfig } from "vitest/config";

/**
 * Fast, DB-optional gate: pure lib / domain tests only.
 * Run: `pnpm run test:unit` (safe with DATABASE_URL unset in CI).
 */
const templateRoot = path.resolve(import.meta.dirname);

export default defineConfig({
  esbuild: { jsx: "automatic" },
  root: templateRoot,
  resolve: {
    alias: {
      "@": path.resolve(templateRoot, "client", "src"),
      "@shared": path.resolve(templateRoot, "shared"),
      "@assets": path.resolve(templateRoot, "attached_assets"),
    },
  },
  test: {
    name: "unit",
    setupFiles: ["./vitest.setup.ts"],
    environment: "node",
    environmentMatchGlobs: [["client/src/components/**", "jsdom"], ["client/src/pages/**", "jsdom"], ["client/src/hooks/**", "jsdom"]],
    include: [
      "client/src/lib/**/*.test.ts",
      "client/src/lib/**/*.test.tsx",
      "client/src/hooks/useProviderConversionAnalytics.test.tsx",
      "client/src/hooks/useRevealOnOpen.test.tsx",
      "client/src/const/**/*.test.ts",
      "client/src/components/**/*.test.tsx",
      "client/src/pages/**/*.test.tsx",
      "shared/**/*.test.ts",
      "server/routers/events.trackEvent.test.ts",
      "server/routers/institution.test.ts",
      "server/routers/e2e-tests.test.ts",
      "server/routers/enrollment-payment-flows.test.ts",
      "server/lib/**/*.test.ts",
      "server/services/facility-registry.service.test.ts",
      "server/routers/fellowship-care-signal-streak.test.ts",
      "server/routers/platform-feedback.test.ts",
      "server/_core/**/*.test.ts",
      "server/cne/**/*.test.ts",
    ],
    exclude: [
      "client/src/lib/voice/**",
      "client/src/lib/resus/**",
      "client/src/lib/offline/**",
      "client/src/lib/predictive/**",
      "**/node_modules/**",
      "**/dist/**",
    ],
  },
});
