import type { TemplateArtDirection } from "./template-art-catalog";
import { getSpatialComposition, spatialCompositions } from "./spatial-compositions";

/** 构图定义首屏的阅读顺序和推荐原生布局。固定栏数时仍使用同一证据顺序。 */
const compositions = {
  curveTimeline: { layout: "free", lead: "经历", brief: "以日期开头，每个关键时期独立成章，按时间递进写清机构、职责变化与实绩。自由布局下省略 position，编译器将各章左右错开放置并在标题旁绘制连续曲线。单栏或双栏保留日期顺序。" },
  letter: { layout: "single", lead: "经历", brief: "信笺式左对齐署名，先用短导语交代职责范围，再用 entry 按时间展开经历，成果跟随所属经历。" },
  poster: { layout: "free", lead: "成果", brief: "非对称海报。首屏用一个 article 放代表成果与数字，再展开负责的项目，短技能置于独立窄栏。" },
  index: { layout: "two", lead: "经历", brief: "窄栏作索引，按时间或领域放短标签；宽栏用 entry 放与索引对应的经历和决策。" },
  ledger: { layout: "single", lead: "成果", brief: "横向账页。先用 table 对齐不同阶段的基线、结果与口径，再用 entry 写措施和个人职责。" },
  terminal: { layout: "single", lead: "项目", brief: "日志式左边轨。以一个交付项目开篇，按问题、诊断、变更与验证连续编排 entry，指标放在对应记录旁。" },
  feature: { layout: "two", lead: "项目", brief: "专题报道。以代表作作头条，宽栏用 paragraph 加 entry 展开过程，窄栏收拢时间、角色和出处。" },
  thesis: { layout: "single", lead: "项目", brief: "论文首页式居中署名。摘要先概括问题与结论，正文按方法、贡献、产出展开；引用或发表记录使用 list。" },
  field: { layout: "two", lead: "经历", brief: "标本手记。宽栏以观察、行动、影响串联实地经历，窄栏用 parallel 编排地点、材料或方法标签。" },
  gallery: { layout: "free", lead: "项目", brief: "展签式案例。先给一项代表作独立宽区，再以短旁注列媒介、周期与分工；后续案例重复该阅读顺序。" },
  binding: { layout: "single", lead: "经历", brief: "线装书式内侧装订边。章节如篇名独立起行，任职或作品按时间分篇，成果以短批注收束。" },
  ticket: { layout: "two", lead: "项目", brief: "票据与存根。宽栏呈现事件或项目，窄栏排列时间、角色和交付记录，逐项对应，用短表格整理节点。" },
  drawing: { layout: "free", lead: "项目", brief: "图纸式标题栏及坐标格。主区给代表项目的约束与方案，旁栏以 table 列尺度、周期和材料，续页展开实施细节。" },
  timeline: { layout: "single", lead: "经历", brief: "按先后排列两至三段 entry，把日期放 title 开头，职责变化写在 detail，以具体交付收尾。连续节点排成纵向时间轴。" },
  diptych: { layout: "single", lead: "项目", brief: "在首个案例放两列原生 table，以改动前和改动后为表头。每行对照同一任务或指标，在表后用 paragraph 说明决策依据。" },
  storyboard: { layout: "single", lead: "项目", brief: "把一项代表项目写成连续两至三幕，每幕一个 entry，title 以镜号及动作开头，detail 交代场景，bullets 写本人的处理与可见结果。" },
  scorecard: { layout: "two", lead: "成果", brief: "首章用 html 的 article、h4、p 放一个主指标和统计周期。随后给出原生 table 明列基线和改动后的值，旁栏放方法和角色。" },
  marginalia: { layout: "two", lead: "项目", brief: "用 paragraph 说明具体问题，紧邻的 HTML blockquote 给出当时的判断与理由，entry 记录执行和验证。窄栏收纳方法、日期或研究对象。" },
  matrix: { layout: "single", lead: "成果", brief: "用三列原生 table 做决策矩阵，首列为评价维度，其余列写各方案的约束与证据。表后用 entry 解释选择及落地成果。" },
} as const;

/** 为每个方向独立选择构图，同一分组内的变体具有不同阅读路径。 */
const directionCompositions = {
  // 格言先提出原则，再按各自构图安排经历或证据；线描变体保留不同阅读顺序。
  penBurst: "drawing", screenCloud: "field", nibSequence: "matrix",
  mottoStripe: "index", mottoLetter: "letter", mottoMargin: "marginalia", mottoManifest: "poster", mottoJourney: "timeline", mottoProof: "diptych",
  // 图像风格具有各自的阅读顺序；可移动的封套和主贴另由空间网格处理。
  stampAlbum: "timeline", washiNotes: "marginalia", luggageTags: "ticket", labelMaker: "terminal", meritBadge: "scorecard",
  blockManifest: "poster", concreteIndex: "index", hazardGrid: "matrix", xeroxDispatch: "feature", blockReceipt: "ledger", strikeBoard: "scorecard",
  meadowCel: "field", nightCel: "timeline", keyFrames: "storyboard", colorScript: "diptych", celArchive: "thesis", skylineCel: "drawing",
  jojoPanels: "storyboard", inkSpread: "feature", fourPanel: "timeline", toneProof: "diptych", speechNote: "marginalia", splashPage: "poster",
  moire: "feature", contour: "field", oscilloscope: "scorecard", vanishing: "drawing", prismPrint: "diptych", scanFilm: "storyboard",
  editorial: "letter", precision: "index", archive: "binding", ledger: "ledger", botanical: "field",
  manuscript: "thesis", briefing: "feature", notary: "drawing",
  swiss: "poster", gallery: "gallery", bauhaus: "drawing", blueprint: "index", cinema: "feature", signal: "terminal",
  marquee: "ticket", cobalt: "ledger",
  hairline: "index", quietSerif: "thesis", carbon: "terminal", sandstone: "letter", monoNote: "ledger", softMargin: "field",
  boardroom: "ledger", annual: "binding", capital: "index", strategy: "letter", clientBook: "field", executive: "feature",
  terminal: "terminal", telemetry: "poster", schema: "ledger", silicon: "drawing", spectrum: "gallery", release: "index",
  feature: "feature", broadsheet: "ledger", folio: "thesis", dispatch: "poster", review: "letter", digest: "index",
  preprint: "thesis", labbook: "terminal", atlasStudy: "drawing", seminar: "binding", observatory: "gallery", fieldwork: "field",
  fern: "field", tide: "index", terracotta: "gallery", alpine: "drawing", meadow: "feature", dune: "thesis",
  contactSheet: "gallery", exhibit: "index", prototype: "poster", lookbook: "feature", interaction: "ticket", processBook: "terminal",
  inkstone: "binding", vermilion: "poster", porcelain: "field", bamboo: "index", threadbound: "thesis", lacquer: "gallery",
  ticket: "ticket", typewriter: "letter", gazette: "feature", vinyl: "gallery", letterpress: "binding", filmroll: "poster",
  sectionCut: "drawing", concrete: "index", planbook: "ledger", modernist: "poster", facade: "gallery", landscape: "field",
  curveTimeline: "curveTimeline", careerAxis: "timeline", relay: "diptych", turningPoint: "marginalia", rehearsal: "storyboard", serviceMap: "index", yearbook: "binding",
  metricLead: "scorecard", delta: "diptych", evidenceMap: "matrix", cohort: "timeline", auditNotes: "marginalia", instrument: "drawing",
  shotList: "storyboard", callSheet: "index", directorsNotes: "marginalia", cutRoom: "diptych", creditsRoll: "timeline", screening: "feature",
  designProof: "diptych", marginReview: "marginalia", decisionGrid: "matrix", iteration: "timeline", journeyFrames: "storyboard", testResult: "scorecard",
} as const satisfies Record<Exclude<TemplateArtDirection, keyof typeof spatialCompositions>, keyof typeof compositions>;

/** 读取具体方向的构图与内容编排，供模型、工具和纸面示意共同使用。 */
export function getTemplateComposition(id: TemplateArtDirection) {
  if (Object.hasOwn(directionCompositions, id)) {
    const kind = directionCompositions[id as keyof typeof directionCompositions];
    return { kind, frame: kind, ...compositions[kind] };
  }
  // 空间方向按独立网格标识构图，版头与证据框仍可复用既有印刷规则。
  const { frame, lead, brief } = getSpatialComposition(id)!;
  return { kind: id as keyof typeof spatialCompositions, frame, lead, brief, layout: "free" as const };
}
