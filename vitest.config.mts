import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/** 与 TypeScript 使用同一应用根路径，使测试可以直接加载各层模块。 */
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
