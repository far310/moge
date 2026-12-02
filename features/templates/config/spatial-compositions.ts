/** 一行使用十二轨网格。起始轨从零计数，可选下移量按纸面像素计算。 */
type Slot = readonly [start: number, span: number, drop?: number];

/** 构图指明阅读顺序、版头处理和可循环使用的章节行。 */
type SpatialComposition = {
  lead: "项目" | "经历" | "成果";
  brief: string;
  frame: "poster" | "thesis" | "gallery" | "index" | "ledger" | "field" | "drawing" | "ticket" | "feature" | "binding";
  rows: readonly (readonly Slot[])[];
};

/** 空间构图将案例与证据分配到不同跨度，每行按最高章节排下一行。 */
export const spatialCompositions = {
  // 唱片封套通栏放主打项目，内页左侧列署名、右侧写成果。
  recordSleeve: { frame: "gallery", lead: "项目", brief: "首章通栏写主打项目，第二行左侧短章放制作署名，右侧宽章写发行成果，再通栏写经历。", rows: [[[0, 12]], [[0, 4], [4, 8, 18]], [[0, 12]]] },
  // 海报正文按内容职责区分主画面、展签和署名，每条窄轨只承载一段短信息。
  stickerSheet: { frame: "gallery", lead: "项目", brief: "首章宽贴放代表作，右侧小贴只写验证数字。下一行左侧贴研究方法，右侧展开个人决策；最后通栏写工作经历。", rows: [[[0, 8], [8, 4, 45]], [[1, 4, 22], [5, 7]], [[0, 12]]] },
  diagonalPress: { frame: "poster", lead: "项目", brief: "首章靠左提出项目命题，第二章沿斜轴右移给出决策和结果，第三章通栏展开任职经历。", rows: [[[0, 9]], [[3, 9]], [[0, 12]]] },
  playbill: { frame: "thesis", lead: "项目", brief: "中央首章写领衔项目，下一行两幕分别讲本人负责的环节、团队交付，末章回中线写经历。", rows: [[[1, 10]], [[0, 6], [6, 6]], [[2, 8]]] },
  risoDuotone: { frame: "feature", lead: "成果", brief: "先左右对读一次迭代的原稿与结果，第三章以宽幅校样写决策依据，之后通栏展开职业经历。", rows: [[[0, 6, 20], [6, 6]], [[1, 11]], [[0, 12]]] },
  stubPoster: { frame: "ticket", lead: "项目", brief: "首章左存根只列角色、时间和媒介，第二章在主票写代表项目；下一行通栏写实施过程与任职记录。", rows: [[[0, 3], [3, 9]], [[0, 12]]] },
  steppedDeco: { frame: "field", lead: "成果", brief: "首章居中提炼关键成果，下一行对称排方法与验证，最后宽幅居中写经历与后续影响。", rows: [[[2, 8]], [[1, 5], [6, 5]], [[0, 12]]] },
  staircase: { frame: "poster", lead: "经历", brief: "以职责起点、独立项目、团队影响为前三章，每章向右进两轨，阶段成果随章附上。", rows: [[[0, 8]], [[2, 8]], [[4, 8]]] },
  triptych: { frame: "drawing", lead: "项目", brief: "前三章是同一项目的问题、行动、验证，各用一段短文并列读完；随后通栏展开任职经历。", rows: [[[0, 4], [4, 4], [8, 4]], [[0, 12]]] },
  frontPage: { frame: "feature", lead: "项目", brief: "通栏头条写代表项目的结论，接下来两章并列展开本人决策与落地过程，最后通栏写履历。", rows: [[[0, 12]], [[0, 6], [6, 6]], [[0, 12]]] },
  crossWeave: { frame: "binding", lead: "项目", brief: "第一行左宽案例、右窄成果，下一行左窄方法、右宽经历；窄章只写一项可核实证据。", rows: [[[0, 8], [8, 4, 24]], [[0, 4, 24], [4, 8]]] },
  hourglass: { frame: "thesis", lead: "经历", brief: "先通栏概括职责，再以内收的案例和居中的关键指标逐步聚焦，最后向两侧展开方法与成果。", rows: [[[0, 12]], [[1, 10]], [[3, 6]], [[1, 10]]] },
  sideCaption: { frame: "gallery", lead: "成果", brief: "左侧先放关键数字或展签，右侧下沉的宽区讲述对应案例，下一章跨过中线展开职业经历。", rows: [[[0, 4], [4, 8, 64]], [[2, 10]]] },
  fanFold: { frame: "ticket", lead: "项目", brief: "把三个阶段写成简短独立章节，横向依次下移；下行用宽栏回顾关键取舍，旁边短栏给出验证。", rows: [[[0, 4], [4, 4, 40], [8, 4, 80]], [[0, 8], [8, 4]]] },
  centralAxis: { frame: "field", lead: "成果", brief: "中央首章突出一次可量化交付，两翼并排写出两条独立支持证据，回到中央收束成个人贡献。", rows: [[[2, 8]], [[0, 5], [7, 5]], [[2, 8]]] },
  ledgerStrip: { frame: "ledger", lead: "成果", brief: "先将目标、结果分列两侧，再以一条跨页宽的记录解释统计口径，末行三格放方法、工具和资历。", rows: [[[0, 6], [6, 6]], [[0, 12]], [[0, 4], [4, 4], [8, 4]]] },
  cantilever: { frame: "index", lead: "项目", brief: "首章从右侧伸出展示主案例，次行左侧宽栏承接关键决策，右侧短章下沉放指标，末行通栏写经历。", rows: [[[3, 9]], [[0, 7], [8, 4, 52]], [[0, 12]]] },
} as const satisfies Record<string, SpatialComposition>;

/** 返回新方向的空间构图，历史方向沿用原有布局。 */
export function getSpatialComposition(id?: string): SpatialComposition | undefined {
  if (id && Object.hasOwn(spatialCompositions, id)) return spatialCompositions[id as keyof typeof spatialCompositions];
}

/** 将章节按顺序分配到网格，按纸宽、页边与沟槽返回像素坐标；纵向高度由调用方按真实内容决定。 */
export function getSpatialSlots(plan: SpatialComposition, count: number, paperWidth: number, padding: number) {
  const gutter = Math.round(paperWidth * 0.028);
  const pitch = (paperWidth - padding * 2 + gutter) / 12;
  const slots: { row: number; x: number; width: number; drop: number }[] = [];
  for (let row = 0; slots.length < count; row++) {
    for (const [start, span, drop = 0] of plan.rows[row % plan.rows.length]) {
      slots.push({ row, x: Math.round(padding + start * pitch), width: Math.round(span * pitch - gutter), drop });
      if (slots.length === count) break;
    }
  }
  return slots;
}
