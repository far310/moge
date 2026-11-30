# Moge 编辑器 Skill、Agent 与 MCP

| 组件                                                   | 用途                                                                                 |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| [Skill](../../.agents/skills/moge-editor/SKILL.md)     | 告诉 Codex 如何维护自定义格式、定位原稿和写回入口、验证预览及协作行为。              |
| [Agent](../../.codex/agents/moge_editor_reviewer.toml) | 只读审查编辑器改动，给出格式丢失和写回冲突的代码位置与复现条件。                     |
| [MCP](server.ts)                                       | 直接调用项目当前的编辑器 schema 和 Markdown 解析器，列出能力并比较原稿与候选稿结构。 |

## 使用方式

用 `.nvmrc` 指定的 Node.js 安装项目现有依赖，然后从仓库根目录打开 Codex。项目已在 [Codex 配置](../../.codex/config.toml) 中声明 MCP，受信任的项目会加载该配置。用 `$moge-editor` 调用 Skill，或要求「让 moge_editor_reviewer 审查这次翻译写回是否会弄坏双栏和表格」。[Codex 自定义 Agent](https://developers.openai.com/codex/subagents) · [Codex MCP](https://developers.openai.com/codex/mcp)

## MCP 工具

- `get_editor_capabilities` 返回实际 schema 的节点、Mark、编辑器 AI 操作和代码默认限额。后台的生效配置以应用读取的配置为准。
- `compare_markdown_structure` 接受 `original` 和 `candidate` 两个 Markdown 字符串。用项目解析器比较节点类型、属性、层级和 Mark，并检查代码块正文。返回首个结构差异或指出哪份文档解析失败。路径从根节点起，以零为起点，例如 `[0, 1]` 表示第一个顶层节点的第二个子节点。两份源码解析成相同结构时，仍需检查文本归属、事实与视觉效果。

MCP 仅在本地内存中处理传入内容。可以用合成或脱敏样例检查格式。前台编辑器的写回由应用原有入口处理。
