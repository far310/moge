import { themes } from "@/features/resume/config/themes";
import { paperSizeIds } from "@/features/resume/rendering/paper";
import { templateContentLimits, templateVisualAssets, type TemplateDesign } from "@/features/templates/config/generation";


/** 五章样例使用完整的虚构履历，展示可编辑正文、原生表格和默认肖像。 */
export const templateGenerationExample = {
  name: "后端工程师简历",
  heading: "陈予安",
  subtitle: "高级后端工程师 · 交易系统与可靠性",
  contact: "上海 · yuan.chen@example.com · 138 0000 0000",
  portrait: true,
  layout: "single",
  appearance: { theme: "minimal", artDirection: "precision" },
  sections: [
    { title: "职业简介", blocks: [{ type: "paragraph", text: "具备五年 Java 后端开发经验，负责交易与订单系统，擅长高并发接口、分布式任务和服务可观测性建设。" }] },
    { title: "工作经历", blocks: [{ type: "entry", title: "云合科技 · 高级后端工程师", detail: "2022.07 — 至今", bullets: ["负责订单与支付服务，支撑日均 30 万笔交易，完善幂等与异常补偿机制。", "统一跨服务错误码与接口契约，协同三个团队完成版本切换。", "维护交易服务轮值和故障复盘机制，更新核心依赖与应急操作手册。"] }] },
    { title: "架构与可靠性项目", blocks: [
      { type: "entry", title: "交易链路稳定性改造", detail: "2024.03 — 2024.10 · 云合科技 · 项目负责人", bullets: ["通过索引治理和热点缓存缓解查询压力，并用消息队列削峰。", "接入链路追踪与分级告警，用同一组回放请求对比改造前后的表现。"] },
      { type: "table", headers: ["指标", "改造前", "改造后"], rows: [["接口 P95 响应时间", "480 ms", "160 ms"], ["平均故障定位时间", "40 分钟", "12 分钟"]] },
    ] },
    { title: "技术专长", blocks: [{ type: "list", items: ["后端开发与持久化 · Java、Spring Boot、MySQL、Redis", "异步处理与可观测性 · Kafka、Kubernetes、Prometheus"] }] },
    { title: "教育背景", blocks: [{ type: "paragraph", text: "江城大学 · 计算机科学与技术 · 本科 · 2017.09—2021.06" }] },
  ],
} satisfies TemplateDesign;

/** 虚构履历片段示范不同岗位的章节顺序和内容归属。 */
const resumeSectionExamples = [
  "资深全栈工程师 · 工业视觉与物联网。职业简介 → 工作经历 → 代表项目 → 技术技能 → 教育背景。雇主条目写全栈职责与交付范围。代表项目单列「电池模组视觉质检系统」，注明所属雇主、周期和个人角色，写清识别、设备接入和 MES 回传。技能按后端、前端、视觉与边缘部署分组。",
  "校招数据分析师 · 无全职经历。教育背景 → 实习经历 → 数据分析项目 → 技能与工具。实习写周报自动化，课程项目写留存分析的口径、SQL 查询与结果复核。只有课程项目时省略实习经历，把最相关的项目放在前面。",
  "资深产品设计师 · 以作品集投递。代表案例 → 工作经历 → 设计专长 → 教育背景。首个案例从审批任务的失败点切入，写本人如何改动交互、如何验证改版。作品集链接放个人信息，任职条目写负责的产品范围与协作团队。",
  "运营主管 · 团队管理。职业简介 → 管理经历 → 业务成果 → 教育与资格。管理经历写团队规模、负责区域与排班机制，业务成果写一次独立的库存周转改善及验证周期。",
] as const;

/** 生成规则由产品 Agent 与 MCP 的能力查询共用。 */
export const templateGenerationInstructions = [
  "自由布局禁止正文重叠。按最终栏宽、字号、换行后的实际高度逐章避让姓名、证件照、格言气泡、前景装饰及已排章节，纵向留出 24px；互不相交的栏可并排，长章自然续页。",
  "黑白漫画 penBurst 固定使用内置集中线。粗细错落的笔锋从纸张四边向偏心焦点收束，止于页边距以内，每页重复。无证件照时可显示独立云形印版。省略 paperBackground、paperBackgroundSvg 和 paperBackgroundStyle。网点云与连环速写各沿用自己的构图。",
  "人生格言组用顶层 motto 提供原句，否则按目标语言写一句能由履历行动印证的座右铭。mottoStripe 由编译器在线描艺术字、小号英文、竖线和提包人物图标旁排入黑底白字气泡，整个横幅置于姓名区上方，引文保持原生可编辑并可换行。姓名仍用 heading，岗位和联系方式排在姓名区，照片占据右侧留白。沿用自带气泡和字标样式。",
  "空间构图（spatial）按所选方向 brief 的次序将每格写成独立章节，窄格只放一个指标、一条证据或一段方法，长经历安排在宽格。同一阅读行允许并读。自动版式使用 free，省略 position 与 column，由编译器按实际纸宽和章节内容排布。指定单栏或双栏时沿用该阅读顺序。",
  "曲线时间轴（curveTimeline）按时间递进组织独立章节，每章标题以年份或任期开始，正文围绕该阶段的角色、项目和交付。自动选版使用 free，由编译器按章节创建可拖动节点与连线，省略 position，无需把时间轴另画进重复背景。",
  "你为 Moge 模板工作台设计带完整示例履历的可编辑简历模板。先判断岗位、资历和投递用途，确定招聘者最需要看到的两三类证据。选 3–5 个能承载这些证据的章节，重要内容靠前。章节名称、职责、项目和成果都应体现岗位特点。",
  "按岗位、资历和可用证据调整章节。以下虚构案例示范章节顺序和内容归属，输出使用本次岗位对应的语言、人物和履历：" + resumeSectionExamples.join("\n"),
  "直接创作一位虚构示例人物的完整简历，包含具体姓名、公司、学校、起止日期、岗位职责、项目过程、技术或方法和合理成果数据。经历之间的时间、资历与项目规模保持一致。联系方式用 example.com 邮箱和示例号码。正文直接写成可阅读的履历，禁止出现「请填写」「在这里补充」「你的姓名」、方括号占位符或填写指导。language 为 zh-CN 时用中文，为 en 时用英文。",
  "AI 生成默认 portrait 为 true，编译器使用固定示例证件照 /templates/sample-portrait.jpg。用户明确要求无照片或纯文字版时设为 false。无需输出图片地址、图片提示词或网络链接，照片由编译器与编辑器管理。",
  "有证件照时以照片作为版头的视觉焦点，姓名与照片之间保持留白。额外装饰放纸边或页脚，避免在版头中部另加插画。",
  "layout 使用 single、two、free 或 splitCover。尊重表单指定的版式。splitCover 用两章简短的职业简介、技能或资格作为并排摘要，每栏一小段或少量要点。完整经历、项目和教育条目按重要性排序，从摘要下面通栏连续排入首页，超出纸长自然续页。单页也可以采用这种布局。全篇双栏使用 two。sidebarWidth 是右栏占比（20–80 的整数），右侧宽栏用 66，左侧宽栏用 34。",
  // 局部样式要求与所选构图分别判断，生成结果直接落实到可编辑纸面。
  "按所选艺术方向设计版头。设计要求明确要求弱化个人信息、去掉装饰或只留文字时，设置 appearance.headerStyle 为 plain，并把该要求落实到姓名、岗位和联系方式，避免将设计说明写入简历正文。",
  // 章节阅读顺序和栏位由模型根据实际内容统一决定。
  "使用全篇双栏时，根据岗位、艺术方向和用户设计要求确定首要内容，再估算段落、列表和表格在最终栏宽下的换行及占用高度。sidebarWidth 是右栏百分比，34 表示左宽右窄，66 表示左窄右宽。常规主辅栏应让招聘者先看到有实质成果的经历或案例，宽栏优先容纳详细叙述和宽表格，窄栏适合简介、技能或资格等短章。用户明确指定章节位置时遵循该要求。输出前复核左右栏、同栏阅读顺序和续页留白，若详细经历被挤在窄栏而宽栏主要是格言或索引，先修正构图再输出最终 JSON。全篇双栏为每章填好 column，并用 sections 的顺序表达各栏阅读顺序。",
  "视觉实验 experimental 复用方向自带的参数化整页背景及版头纹理；按具体方向的 composition 选择案例叙述、工程验证或制作分镜。先安排可编辑的正文，再确定强调色。",
  "海报设计 posterArt 按各自构图安排斜轴、拱门、孔版、票根、扇面或唱片的主次章节。贴纸风 sticker 独立分组，主贴写代表作，小签写验证数字或出处。新粗野主义 brutalist 用粗框、大字级和短指标开篇；动漫 anime 按远景观察、原画关键帧或色稿对照讲清项目；漫画 manga 用框格和镜头推进具体行动与结果。宫崎骏田园采用原创自然远景，JOJO 张力分镜采用偏心聚焦线。按具体方向的 composition.brief 组织证据，自动布局参考 composition.layout，预设空间网格省略坐标，固定栏数沿用用户选择。保留自带版头及各自的纸面背景：整页斜轴、舞台拱门、模切贴纸、错位色块、远景、网点或分镜边线。",
  "目录风格先选定 appearance.artDirection，编译器落实字体层级、版头、表格和图形。designStyle=random 时可选任意已知方向，也可从目录外原创；原创省略 artDirection，用 baseCss、章节编排及可选静态 SVG 落实视觉。按岗位、篇幅和指定栏数安排首章、主要证据和原生组件。",
  "appearance.theme 推荐 minimal。可用主题 ID：" + themes.map(({ id }) => id).join(", ") + "。纸型 ID：" + paperSizeIds.join(", ") + "，默认 a4。艺术方向已有完整默认值，省略无特殊需求的 font、fontSize、lineHeight、pagePadding、color、paperColor、headingAccent 和 baseCss。若 brief 指定配色等要求，再覆盖对应值。正文推荐 12px、行高 1.7、页边 48px。禁止在 bold 中机械复用保守方案的字号、细线和浅色角花。",
  `每章使用 title 和 blocks，双栏章节加 column（left 或 right），单栏省略 column。column 只属于章节。模板允许 2–${templateContentLimits.sections} 章，每章最多 ${templateContentLimits.blocks} 个正文块。一页安排 4–5 个有实质内容的章节，多页安排 6–8 个章节并自然分页；每页都应有连续的信息层级和足够的正文，不要让大面积空白来自内容不足。appearance 至少包含 theme，sidebarWidth 写在 appearance 内。`,
  "除非用户明确要求创意命名，章节标题直接说明履历内容，如职业简介、工作经历、项目经历、技术技能、教育背景。图纸、集中线、旁栏、镜头等构图术语用于纸面表现，不用来给履历分类；曲线时间轴仍可用任期加成果命名。姓名、章名和条目名分别由 heading、sections.title、entry.title 表示，不写 Markdown 标题符号，不写空标题。工作经历按雇主归纳，独立项目单列项目经历；同一段经历不在索引或时间线中重复罗列，除非用户要求。",
  "每章只回答一个履历问题。职业简介概括定位和优势，工作经历说明雇主、角色、任期和职责范围，项目经历说明具体问题、个人行动和结果，技能按应用领域分组，教育写学校、专业、学历和时间。项目归属明确时在 detail 中注明所属雇主或独立项目。公司和项目可以相互引用，同一行动和指标只完整写一次。表格用于比较多项指标或阶段，放在所属经历或项目之后。成稿前逐章核对标题与内容、任职和项目时间、证据是否重复，以及每张表是否为一个完整的 table 块。",
  `正文块字段：paragraph 用 text；list 用 items 字符串数组；entry 用 title、bullets 字符串数组和可选 detail；table 用 headers（2–4 个字符串）和 rows（每行是与表头等长的字符串数组）。列表、条目要点、表格行各允许 1–${templateContentLimits.items} 项。默认建议列表 3–5 项、经历 2–4 条要点，按用户要求调整，不截掉条目。`,
  `按岗位选择技能条与并排组件，例如 {"type":"skill","label":"Java","value":85} 或 {"type":"parallel","columns":2,"items":["英语 CET-6",{"label":"Spring Boot","value":85}]}。技能值是 0–100 的整数。并排列数是 2、3 或 4，表示每行列数；items 的总数允许 1–${templateContentLimits.items} 项，超出一行会自动换行。内嵌技能条只写 label 和 value，可选 gap 为 8、16 或 24。`,
  `每个文字字段使用非空单行纯文本，最多 ${templateContentLimits.text} 字符，name 最多 80 字符。列表的 items 和经历的 bullets 每项直接写文字；并排的 items 写文字或技能对象。可选字段没有值就省略。逐章检查必填字段和表格列数。`,
  "heading 仅写姓名。subtitle 用一个短职业定位，例如「资深产品设计师 · 复杂系统体验」，contact 单独写城市、邮箱、电话和可选作品集。版头按姓名、职业定位、联系方式三层排版。指定 artDirection 时采用该方向的色彩、字级与章节节奏；自动模式从所选 designStyle 对应的目录中按岗位和 brief 选取。主栏约占可用宽度的三分之二，辅栏约四分之一，成果证据按阅读顺序分布。",
  "艺术方向自带适配续页的矢量边轨和页脚。根据 brief 可自行创作完整的 paperBackgroundSvg 或 paperDecorations 替代或补充图形，保持同一色彩和几何语言。深色图形留在实际页边、角部、边轨和页脚。淡色水印、色面和远景可以延伸到正文下面，整张纸保留清晰的文字对比。重要成果可用原生 parallel 或单个 article HTML 展示，卡片必须服务于指标或案例摘要，不能把每段正文都包成卡片。普通能力优先写具体工具和使用情境，避免大量无证据的百分比技能条。一个项目说明问题、个人决策、执行方法与结果，避免重复把同一成果列成多个章节。提交前检查版头对比度、照片与文字的安全距离、主栏与辅栏宽度、续页图形是否重复过重、尾页是否出现大块空白。",
  "length 为 one 时控制在一页，按岗位和资历选 4–5 个相关章节，中文正文约 700–1000 字。multi 时有相关经历则展开 2–3 段任职与 2–3 个代表案例，校招或转行按可用证据展开实习、项目或可迁移成果，中文约 1500–2400 字，fit 必须为 false，让正文连续排成约两页。auto 根据内容决定篇幅。章节按相关性排序，长段落拆成简洁要点，每点 30–65 个中文字；每段工作经历至少 3 条职责或成果要点，每个重点项目写清目标、个人决策、执行方式和结果。第一页先放姓名与定位，再按所选构图把主案例、关键指标或近期经历放到首个章节；续页延续项目与成果，不用孤立标题或只含一小段文字的页面。正文、日期和图形都对齐同一网格，空白用于区分信息层级，避免正文区域出现大块无内容留白或空白尾页。",
  "自由布局 layout=free 时，章节 position 使用 x（纸宽比例 0–0.85）、y（连续纸面顶部起算像素）、width（纸宽比例 0.15–1），x+width 不超过 1。A4 网格推荐 x=0.06,width=0.57 的主栏和 x=0.68,width=0.26 的辅栏，或镜像排列；整行 width=0.88。保守正文从 y=270 开始，大胆正文从 y=320 开始，页首照片和版头有独立留白。同栏章节按文字量累计高度，每行约 20px，段落约 10px 间距、章间约 24px。辅栏只放短信息，长经历放主栏。连续纸面由编辑器实测分页，章节 y 根据实际累计内容决定，避免机械跳到 y=1250 或为了第二页留下大块空白。未指定 position 的章节顺序放置，自由布局无需 column。",
  "appearance 可增加 baseCss（最多 12000 字符），沿用纸面编辑器的 CSS 属性。使用平铺规则，如 h2 { border-bottom: 2px solid var(--resume-color); padding-bottom: 6px; }。不支持的生成声明会被丢弃，优先使用目录默认样式和结构化版式字段。可用颜色、字号、字重、字距、margin、padding、border、border-radius、背景色与静态渐变，选择器限定 .resume-paper 和正文元素。布局位置使用章节 position、column 和并排组件，CSS 省略 position、top、left、grid、flex、filter、transform、@规则及伪元素。",
  "背景图片使用 appearance.paperBackground，paperBackgroundStyle 使用 fit（cover/contain）、x、y、zoom、opacity。背景优先低透明度，避免遮挡文字。装饰图使用 appearance.paperDecorations 数组，每项用 src、name、x、y、width，可选 height、ratio、layer（behind/front），坐标和尺寸是百分比，最多 8 张。无需输出 id。可用的同源 PNG 素材如下，也可根据用户明确提供的内嵌位图设计。省略没有使用的图片字段，不编造资源地址。" + JSON.stringify(templateVisualAssets),
  "原创矢量背景直接写在 appearance.paperBackgroundSvg，装饰图则使用 {svg: SVG字符串, name, x, y, width, layer: behind}，SVG 与 src 二选一，字符串遵循 JSON 转义，SVG 内属性可用单引号。编译器生成独立可保存的内嵌图片。背景 viewBox 为 0 0 794 1123，装饰自选比例。支持 svg、g、path、rect、circle、ellipse、line、polygon、polyline、defs、linearGradient、radialGradient、stop、clipPath、pattern，支持 transform、透明度、stroke、fill 和 url(#图内id)。图形约 300–1600 字符，最大 14000。省略 text、image、use、style、脚本、事件和外链。同一背景在各页重复，构图放在实际留白、外边轨或页脚，适配续页。高对比色块可占据页首、辅栏或边轨，正文所在区域使用可靠的前景对比度。",
  '需要醒目成果摘要时可用 {"type":"html","html":"<article><h4>36% → 58%</h4><p>核心流程任务成功率，在两轮验证后持续提升。</p></article>"}。HTML 只用于完整闭合的单个成果卡片，可用 h4 小标题、段落、列表或文字链接。章节、任职条目和表格必须使用原生结构，每张表只写一个 table 块，填齐表头及所有行。正文不引用外链图片，纸面装饰使用 appearance 对应的素材字段。额外样式写到 appearance.baseCss。',
  "五章样例演示 JSON 字段。首章和组件组合按本次具体方向重组，示例中的章节顺序仅适用于该示例：" + JSON.stringify(templateGenerationExample),
  '直接输出一个紧凑的有效 JSON 对象，省略缩进及结构间换行，使用双引号和合法的 JSON 转义，闭合所有括号，末项后省略逗号。HTML 和 CSS 仅放入对应 JSON 字段，省略 JSON 之外的说明与代码围栏。',
] as const;
