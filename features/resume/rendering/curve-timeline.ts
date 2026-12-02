/** 编排一个时间节点，交错的两个文字区之间给曲线留出连续的空白。 */
export function getTimelineLane(index: number, paperWidth: number, padding: number) {
  const left = index % 2 === 0;
  const width = Math.round((paperWidth - padding * 2) * (left ? 0.39 : 0.41));
  return { x: left ? padding : paperWidth - padding - width, width };
}

/** 把节点放在章节朝向纸心的一侧，并与标题的首行对齐。 */
export function getTimelinePoint(left: number, top: number, width: number, paperWidth: number) {
  const edge = left + width / 2 < paperWidth / 2 ? left + width + 15 : left - 15;
  return { x: Math.max(6, Math.min(paperWidth - 6, edge)), y: top + 12 };
}

/** 相邻节点以垂直切线平滑过渡，拖动或跨页不改变履历的先后顺序。 */
export function getTimelinePath(points: ReturnType<typeof getTimelinePoint>[]) {
  return points.map(({ x, y }, index) => {
    if (!index) return `M${x} ${y}`;
    const previous = points[index - 1];
    const middle = (previous.y + y) / 2;
    return `C${previous.x} ${middle} ${x} ${middle} ${x} ${y}`;
  }).join(" ");
}

/** 用当前纸面实际章节框更新连线；连续纸面、分页拖动副本和导出使用同一坐标系。 */
export function syncTimelineCurve(paper: HTMLElement) {
  const layer = paper.querySelector<SVGSVGElement>(":scope > [data-timeline-curve]");
  if (!layer) return;
  const bounds = paper.getBoundingClientRect();
  const width = paper.offsetWidth;
  if (!width || !bounds.width) return;
  const scale = width / bounds.width;
  const points = Array.from(paper.querySelectorAll<HTMLElement>("[data-timeline-stop]"), section => {
    const rect = section.getBoundingClientRect();
    const title = section.querySelector("h2")?.getBoundingClientRect();
    return getTimelinePoint((rect.left - bounds.left) * scale, ((title?.top ?? rect.top) - bounds.top) * scale, rect.width * scale, width);
  });
  layer.querySelector("path")!.setAttribute("d", getTimelinePath(points));
  // 章节可恢复流排或从正文删除，节点数量始终以当前原稿为准。
  const group = layer.querySelector("g")!;
  while (group.childElementCount > points.length) group.lastElementChild!.remove();
  points.forEach(({ x, y }, index) => {
    const node = group.children[index] ?? group.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "circle"));
    node.setAttribute("r", "5");
    node.setAttribute("cx", String(x));
    node.setAttribute("cy", String(y));
  });
  layer.setAttribute("height", String(Math.max(1, ...points.map(({ y }) => Math.ceil(y + 7)))));
}
