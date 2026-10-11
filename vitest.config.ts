import { defineConfig } from "vitest/config";
import solidPlugin from "vite-plugin-solid";
import path from "path";

export default defineConfig({
  plugins: [
    solidPlugin({
      hot: false,
    }),
  ],
  resolve: {
    alias: {
      "~": path.resolve(import.meta.dirname, "./src"),
    },
    conditions: ["development", "browser"],
  },
  test: {
    environment: "jsdom",
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary", "json"],
      reportsDirectory: "./coverage",
      include: ["src/engine/**/*.ts", "src/components/**/*.tsx"],
      exclude: [
        "src/**/*.test.ts",
        "src/**/*.test.tsx",
        "src/components/Editor.tsx",
        "src/components/MachineThumbnail.tsx",
        "src/components/TestModal.tsx",
        "src/components/TestPanel.tsx",
        "src/components/GBAFilter.tsx",
        "src/components/InviteModal.tsx",
        "src/engine/compiler/lexerHighlighting.ts",
        "src/engine/compiler/ast.ts",
        "src/engine/compiler/lexertokens.ts",
        "src/routes/api/ai/**/*.ts",
      ],
    },
  },
});
