# 目录与依赖

从页面找代码时，先在 `app/` 找路由，再跟到 `components/business/<业务>/` 找界面。数据、保存策略或渲染算法在同名的 `features/` 模块。只有出现共享需求时才增加目录。

| 代码职责 | 位置 | 实例 |
| --- | --- | --- |
| URL、布局、加载入口、元数据、Provider 组合 | `app/` | [根布局](../app/layout.tsx)、[平台 API](../app/api/platform/%5B...path%5D/route.ts) |
| 业务界面及其样式 | `components/business/` | `home` 首页、`workspace` 工作台、`editor` 编辑器、`resume` 纸张与照片、`templates` 模板、`sharing` 分享、`account` 账户、`admin` 后台、`help` 指南、`platform` 平台面板 |
| 通用组件 | `components/common/` | `layout` 品牌及页头页脚、`navigation` 路由过渡、`loading` 折纸加载、`identity` 头像、`feedback` 通知 |
| 通用交互控件 | `components/ui/` | `actions` 按钮、`selection` 选择控件、`forms` 搜索和滑块、`overlay` 弹窗、`table` 表格；共用样式与控件同层 |
| 独立 Web Component | `components/web-components/` | [Lit 注册和 React 桥接](../components/web-components/README.md) |
| 业务逻辑与配置 | `features/<业务>/` | `editor/collaboration` 共用文档协议，`resume/library` 本地库，`resume/rendering` 排版与导出，`templates/config` 模板目录，`account/session` 会话请求 |
| 共享类型 | `types/common/`、`types/business/<业务>/` | 通用分页、编辑会话、简历、订单、社区模板、后台列表和平台状态；组件私有 Props 和数据库行类型随实现维护 |
| 跨业务配置、技术适配、纯工具 | `config/`、`lib/`、`utils/` | [站点导航](../config/navigation.ts)、`lib/http` 请求、`lib/query` 缓存、`lib/browser` 下载、[日期工具](../utils/shanghai-day.ts) |
| HTTP 与数据服务 | `server/` | `http/routes` 按业务分发；`auth` 管理会话、钱包和权限；`security` 加密；`config` 部署来源；`services` 按业务分组；`db` 数据库与迁移；`collaboration` 实时协作服务 |

**编辑器与简历。** 简历编辑统一使用 `/editor/[id]`，原有 `/editor-v2/[id]` 和 `/cloud/[id]` 地址会自动跳转，并保留查询参数。普通简历、协作链接和后台模板复用 [编辑工作区](../components/business/editor/shared/editor.tsx)，云端原稿由 [CloudStudio](../components/business/editor/cloud/cloud-studio.tsx) 同步。编辑器自己的偏好、Tiptap 文档转换和 Yjs 同步属于 `features/editor/`；首页、编辑器、后台和分享页都需要的纸张与排版属于 `resume/`。

**配置与类型。** 首页和工作台的菜单可以分别变更，因此工作台菜单放在 `features/workspace/config/`。只有全站通用的导航放在 `config/`。后台可以修改并发布的运营配置属于 `server/services/settings/`。由 Zod 校验的类型从同一份 schema 推导，跨模块使用 `import type`，避免类型导入引入客户端组件或服务端运行时代码。

**依赖方向。** 页面可以组装组件；业务组件可以使用业务能力和公共控件；`features/` 不依赖组件。`common`、`ui`、`lib` 和 `utils` 不反向导入具体业务。客户端和服务端都要用的文档转换放在 `features/editor/collaboration/`，数据库和授权检查只在 `server/` 执行。`pnpm check:boundaries` 可以单独检查这些约束。
