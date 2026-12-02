import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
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
