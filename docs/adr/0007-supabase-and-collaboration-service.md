# Supabase 托管数据与文件，独立服务承载实时协作

状态：已接受，2026-11-13 第四轮访谈确认。

采用 Supabase PostgreSQL 与私有 Storage 托管业务数据和附件，Drizzle 负责数据访问与迁移。Reown/AppKit 钱包登录建立平台会话，Next.js 服务端验证账户、文档归属和操作权限；高权限数据库和存储凭据不下发浏览器。

Hocuspocus 独立服务承载 Yjs 文档同步与光标状态，需要能够持续运行 WebSocket 的部署环境；Supabase Realtime 的广播和在线状态不能替代文档合并。协作服务持久化 Yjs 状态，分享关闭时撤销已有连接的读写能力并阻止重连，而非仅在下次登录检查。
