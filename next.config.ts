import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
  /** 将旧简历地址统一转到现有编辑器，并保留简历 ID 和查询参数。 */
  async redirects() {
    return [
      {
        source: "/editor/:id",
        destination: "/editor-v2/:id",
        permanent: true,
      },
      {
        source: "/cloud/:id",
        destination: "/editor-v2/:id",
        permanent: true,
      },
    ];
  },
};
export default config;
