# 墨格 MOGE

把经历，写成一张能投的纸。

一个无需账号的本地简历工作台，使用用户提供的墨格品牌资源重新实现。内容以 Markdown 为唯一来源，支持 Tiptap 可视化编辑、实时 A4 预览、主题定制、历史版本和多格式导出。

## 开发

需要 **Node.js 22.13+** 和 pnpm 9+。

```sh
pnpm install
pnpm dev
```

访问 http://127.0.0.1:3000 。生产构建和启动：

```sh
pnpm build
pnpm start
```

项目使用 Webpack 构建，避免受限本机环境下 Turbopack 子进程监听端口的问题。

## 功能

- 首页、简历工作台、模板中心、编辑器、使用指南。
- 新建、复制、删除、搜索简历；卡片或 TanStack Table 表格视图。
- 12 个原创岗位示例、8 个主题，按方向与风格筛选，预览和下载源码。
- Markdown / Tiptap 双模式；标题、粗斜体、下划线、高亮、列表、引用、表格、链接、图片。
- 左右容器扩展（`::: left`、`::: right`）、`icon:` 图标、`==高亮==`、`++下划线++`。
- 颜色、字体、字号、行距、页面留白、本地证件照、受限的自定义 CSS。
- 自动保存、本地 30 个历史版本、恢复前备份、JSON 导出与合并导入。
- MD、高清 PNG 长图、按 A4 分页的图片 PDF；浏览器打印支持可选择文字的 PDF。
- 本地规则纠错、单页排版压缩、编辑与预览滚动跟随。
- 手机端编辑 / 预览切换，尊重系统减少动画偏好。

## 技术

Next.js App Router、React 19、TypeScript、Tailwind CSS 4、HeroUI 3、Lucide React、TanStack Store / Query / Table、Tiptap Markdown、React Hook Form / Zod、Motion、Day.js、Vitest、Playwright。

模板通过 `/api/templates` 提供，由 TanStack Query 缓存。个人简历只保存在当前浏览器，不存在假登录或假云端保存。

## 数据与边界

localStorage 键为 `moge.library.v1`。清理浏览器数据或更换浏览器后不会自动恢复，应定期下载完整 JSON 备份。存储空间不足时会显示失败提示，内存中的改动仍可备份。导入同 ID 简历会分配新 ID，不覆盖原有内容。

PDF 下载是高清图片 PDF，保留排版但文字不能选择；可选中文字的版本请使用浏览器打印。外部图片受 CORS 约束，生成 PNG / PDF 可能失败。本地照片仅支持 1MB 以内 PNG/JPG/WebP。

自动单页会将字体最多缩小 25%；长内容仍会分页。规则检查不保证发现所有问题。AI 翻译/润色、账号、云同步、会员支付和公开分享不在本版范围内。

Markdown 可视化编辑会规范化标记写法；HTML 作为不可执行源码展示。表格内容支持编辑，列宽调整属于可视化临时状态，Markdown 不存储列宽。

## 检查

```sh
pnpm typecheck
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
```

已运行的检查及当前环境限制见 `outputs/交付说明.md`。E2E 使用独立浏览器上下文和纯示例数据，不读取用户真实简历。可通过 `MOGE_BASE_URL`、`MOGE_EXTERNAL_SERVER=1` 与 `MOGE_CHROMIUM_PATH` 指定已有服务器或 Chromium。

## 目录

- `app/` — 页面与模板 API。
- `components/` — 编辑、预览与界面。
- `lib/` — 内容模型、存储、Markdown 扩展、纠错与导出。
- `tests/` — 单元测试与端到端流程。
- `docs/adr/`、`GLOSSARY.md` — 架构决定与领域术语。
- `moge-brand-identity-package/` — 用户提供的设计参考，保留原样。
- `outputs/` — 功能盘点与交付资料。
# moge
