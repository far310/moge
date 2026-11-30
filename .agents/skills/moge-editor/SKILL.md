---
name: moge-editor
description: 维护 Moge 简历编辑器的自定义格式、Tiptap 与 Markdown 转换、Yjs 同步和 AI 写回。在新增编辑器节点、排查排版丢失、设计整篇翻译或润色时使用。
---

# Moge 简历编辑器

1. 先识别入口和文档来源。本地简历沿用本地编辑流程，云端原稿沿用持久化 Yjs，发布内容使用快照。处理云端或源码切换时读 `docs/adr/0010-shared-editor-modes.md`，改自定义格式时读 `docs/adr/0012-editor-v2-simple-editor.md`。
2. 从入口追到写回。编辑器入口在 `components/business/editor/shared/` 与 `components/business/editor/v2/template/`，内容扩展在 `features/editor/content/`。用 `features/editor/collaboration/collaboration-schema.ts` 的转换逻辑确认节点名称、属性及新旧格式兼容。纸面和导出相关改动再追踪 `features/resume/rendering/`。
3. 处理 AI 时，沿 `server/http/routes/ai.ts` 和 `server/services/editor/ai.ts` 确认任务、输入范围、提示词和限额。选区写回查看 `simple-inline-ai-target.ts` 与 `markdown-selection-ai.tsx`，整篇查看 `resume-translation.tsx` 与 `server/http/routes/documents.ts`。
4. 设计结构保真的 AI 写回时，让编辑器保管节点、样式和文档版本，只发送用户确认范围内的可编辑文字。按片段 ID 验证缺项、重复和截断，预览后通过原有编辑事务写入。保留无法安全提取的节点。整篇翻译沿用 `features/resume/translation/translate-document.ts` 的逐片段事务及往返校验，外观键由同目录的 `translation-layout.ts` 迁移。
5. 用一个包含实际自定义结构的样例验证。已连接 `moge-editor` MCP 时，用 `compare_markdown_structure` 比较原稿和候选稿的节点、属性及样式，优先复用 `tests/markdown-roundtrip.test.ts` 和 `tests/markdown-sync.test.ts`。涉及共享交互时按仓库要求验证浏览器。记录实际检查的入口、首个结构差异和未验证的范围。
