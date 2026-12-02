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
- `get_template_generation_capabilities` 返回模板设计的数据格式及岗位、设计风格分组及其具体方向、目标篇幅、布局和组件选择规则。从 get_template_generation_capabilities 的目录读取艺术方向。用户指定 artDirection 时直接采用，自动模式在 designStyle 对应的方向中按岗位与要求选择。`contact` 支持将联系方式与职业定位分层排版。原创背景使用 `paperBackgroundSvg`，装饰项使用 `svg`，由编译器统一校验并保存为内嵌图片。
- `compile_resume_template` 接受结构化设计并返回 `name`、`markdown` 和 `appearance`。它与模板工作台的服务端 Agent 共用校验和编译逻辑。正文使用完整的虚构示例履历，AI 生成默认使用固定示例证件照 `/templates/sample-portrait.jpg`，手动创建不预置照片，`portrait: false` 可生成无照片模板。

模板设计可调用 [生成 Skill](../../.agents/skills/moge-template-generation/SKILL.md) 或 [模板设计 Agent](../../.codex/agents/moge_template_designer.toml)。产品页面在社区和平台模板工作台提供「AI 生成模板」，沿用平台的内容润色服务和 AI 配额。生成支持单栏、双栏、自由章节坐标、背景图、装饰图、静态 HTML 和纸面 CSS。弹窗按实际纸型逐页预览后应用为可编辑草稿，保存和发布入口仍在工作台。

MCP 仅在本地内存中处理传入内容。可以用合成或脱敏样例检查格式。前台编辑器的写回由应用原有入口处理。
