import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
  // Web 产物打包时才启用 standalone，保留完整镜像的 next start 入口。
  ...(process.env.MOGE_WEB_PACKAGE === "1" && { output: "standalone" as const }),
  /** 将旧编辑器地址转到 /editor，并保留简历 ID 和查询参数。 */
  async redirects() {
    return [
      {
        source: "/editor-v2/:id",
        destination: "/editor/:id",
        permanent: false,
      },
      {
        source: "/cloud/:id",
        destination: "/editor/:id",
        permanent: true,
      },
    ];
  },
};
export default config;
