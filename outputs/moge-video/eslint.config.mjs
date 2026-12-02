import { makeConfig } from "@remotion/eslint-config-flat";

/** 将 Remotion 和 React Hooks 的规则应用到 JSX 镜头。 */
export default [
  ...makeConfig({ remotionDir: "src/**/*.jsx" }),
  { files: ["src/**/*.jsx"], rules: { "react/jsx-uses-vars": "error" } },
];
