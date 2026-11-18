<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 项目技术约束（所有 AI 开发任务适用）

### 修改前

- 先读 `package.json`、目标模块与调用处，复用项目已有组件、工具和数据流；以安装版本的文档和类型定义确认 API。
- 使用 `.nvmrc` 指定的 Node.js 与现有 pnpm 依赖环境；增删依赖同步维护 `package.json` 和 `pnpm-lock.yaml`，保留已有 overrides。
- 先检查工作区差异，只修改当前任务涉及的内容，保留用户和其他任务尚未提交的修改。

### 组件边界

- React / Next.js 负责页面、路由、业务状态和应用组合；HeroUI 负责按钮、输入框、选择器、弹窗、表格等通用交互控件。新增控件先检查 `components/ui/` 和现有封装。
- Lit 用于需要独立嵌入、跨框架复用或明确 DOM 封装边界的 Web Components，实现在 `components/web-components/`。普通业务页面继续使用 React；不要仅为使用 Lit 而重写现有页面或控件。
- 新增或修改 Lit 组件前，阅读 `components/web-components/README.md`。React 桥接使用 `@lit/react`；浏览器注册放在客户端加载边界内，兼顾服务端渲染、重复注册和响应式属性更新。
- Web Component 使用 Shadow DOM 时，通过 CSS 变量、slot 或 `::part` 提供外部接口；外部 Tailwind 类不会直接作用于 Shadow DOM 内部。提供可访问名称、必要的键盘交互，并为延迟加载保留尺寸。

### 样式规范

- 样式修改前阅读 `styles/README.md`，按其中职责划分维护样式。一次性的布局调整优先用 Tailwind；可复用页面结构和独立视觉系统放入对应的样式目录。
- 条件类名和外部 `className` 合并统一 `import { cn } from "cn"`，如 `cn("默认类名", { "状态类名": active }, className)`；调用方类名放最后。静态类名直接写字符串。
- 使用现有 `cn` 包处理 Tailwind 冲突，不再新增 `clsx` / `tailwind-merge` 或自制同用途工具；组件变体优先复用现有 `tailwind-variants` 模式。
- 颜色、字体、间距和主题优先复用现有 token 与 HeroUI 主题。动态尺寸等运行时值可用内联样式；品牌、后台和产品样式遵守各自的作用域。

### 数据与依赖

- 服务端请求与缓存沿用 TanStack Query，表单沿用 React Hook Form + Zod，表格沿用现有 DataGrid / TanStack Table。新增实现先检查目标模块采用的模式。
- 编辑器与协作修改沿用 Tiptap、CodeMirror 和 Yjs 的现有职责，先检查 `docs/adr/` 中相关决定与目标模块的数据来源，保持本地、云端原稿、发布快照的边界。
- 新增依赖必须解决当前任务的实际需要，先说明现有依赖为何不足，并在交付中指出真实使用位置；只安装而不接入不算完成。框架替换、全局样式重构和批量迁移须属于用户要求的范围。

### 中文文档与代码注释

- 所有新增和修改的代码都必须配有中文注释；新增或修改的模块、组件、函数、类及对外类型使用中文文档注释（TypeScript / JavaScript 使用 `/** ... */`），说明用途、关键参数、返回值及必要的边界条件。
- 复杂逻辑、状态转换、兼容处理和非直观约束使用中文注释说明原因；修改实现时同步更新相关注释，保证注释与实际行为一致。注释按有意义的逻辑块编写，避免逐行重复代码。
- 新增或更新的项目说明、设计文档和使用文档统一使用中文；保留 API 名称、标识符、命令和必要的英文术语。第三方原文、自动生成内容及 Next.js 自动维护的规则块保留原样。

### 验收与交付

- 代码修改运行 `pnpm typecheck`；组件、依赖或渲染边界变化还需运行 `pnpm build`。按影响范围选择现有单元测试和浏览器用例，纯文档修改检查路径和差异即可。
- 测试从简：优先复用或更新现有用例，只为尚未覆盖的关键行为或明确回归补最少的代表性测试。不要为同一逻辑穷举相似场景，也不要在多个测试层重复验证；验证已有覆盖时，不必为了改动而新增测试。
- Lit 接入须在浏览器验证实际页面渲染和属性更新；共享 UI 变化须覆盖相关桌面与移动端流程。遇到开发模式异常，在生产模式复核，不得删除断言或屏蔽异常来让测试通过。
- 检查本次修改的 diff，交付时说明实际接入位置、验证结果及未解决问题；区分通过、未运行和环境阻塞，不将已有警告描述为本次新增问题。
