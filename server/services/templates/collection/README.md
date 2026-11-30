# 图片参考模板

原图逐张记录在 [screening.tsv](screening.tsv)。例如 `1-004` 对应 `ResumeCollection-main/1.中文简历/004/004.jpg`，平台 ID 为 `image-1-004`，纸面样式为 [image-1-004.css](../../../../components/business/resume/styles/paper/templates/image-1-004.css)。来源属于多页简历合集时，能独立使用的正文页收录在「多页简历精选」。

清单中 `m` 表示手工样稿，`c` 表示独立封面或封底，`k` 表示自荐信或说明页，`x` 表示不适合用当前纸面组件还原。收录代码的三个位依次是布局、标题样式与示例照片位置。`s/h/l/r/d/a/t/g` 分别表示通栏、横幅、左栏、右栏、等宽双栏、横幅双栏、网格表和分组表。`l/b/t/i/p/n` 分别表示线条、色带、短标签、图标、圆角和纯文字。`l/r/c/n` 分别表示左、右、中、无照片。网格表的第二位以 `b/f` 区分空白和示例填写。第四位 `e` 表示来源目录为中文时选用英文正文。

`catalog.ts` 将各张图对应的 CSS 写入原生 `appearance.baseCss`。样稿由 `samples.ts` 与 `screened-samples.ts` 提供，使用普通 Markdown、分栏、技能条和富表格节点。像素清晰的表格使用测得的列宽与合并关系。较淡的表格使用依据原图边距和框线调整的原生表单。图片仅用于确定排版结构、颜色和尺寸，样稿文字和资料使用虚构内容。

使用 `PYTHONDONTWRITEBYTECODE=1 python3 scripts/build-image-templates.py` 可以从本地图集与筛选清单重新生成第二批 CSS 和 `screened.json`。脚本需 Pillow。手工维护的样稿 CSS 由清单的 `m` 标记保护。目录卡片、模板工作台、已套用简历和导出共用发布快照。部署时由 `scripts/bootstrap.ts` 初始化，已有开发数据库可用 `pnpm db:seed` 补齐新增模板并清理旧 `collection-*` 图集模板及其发布历史。已有简历继续使用套用时保存的快照。

`1-009` 是曲线路径样稿。透明 PNG 只绘制曲线、圆节点和页脚山丘，由对应 CSS 作为本地纸面背景载入。头像沿用证件照字段，姓名、章节与内容仍由 Markdown 和双栏节点承载。装饰的位置以 A4 样稿为基准，正文增减仍按平台流式布局排版。

`decorations.tsv` 记录复查收录的装饰版式。双栏的斜切、色带、边框和其他几何色块由各模板的 CSS 背景层绘制，侧栏色块读取首组独立双栏的实时栏宽。插画、曲线路径和墨迹等素材位于 `public/templates/decorations/`。两份原预览空白的表格 `5-031` 和 `5-051` 通过 Word 的纸面预览确认网格，示例资料在平台富表格内可编辑。
