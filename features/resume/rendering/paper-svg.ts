import { parseFragment, serializeOuter, type DefaultTreeAdapterTypes } from "parse5";

/** 原创矢量图的体积上限，足以容纳整页几何构图及渐变。 */
export const paperSvgLimit = 14000;

const svgNamespace = "http://www.w3.org/2000/svg";
const tags = new Set(["svg", "g", "path", "rect", "circle", "ellipse", "line", "polygon", "polyline", "defs", "linearGradient", "radialGradient", "stop", "clipPath", "pattern"]);
const numberAttributes = new Set(["x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy", "fr", "width", "height", "offset", "opacity", "fill-opacity", "stroke-opacity", "stroke-width", "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "viewBox"]);
const paintAttributes = new Set(["fill", "stroke", "stop-color"]);
const enumAttributes: Record<string, RegExp> = {
  "fill-rule": /^(?:nonzero|evenodd)$/,
  "clip-rule": /^(?:nonzero|evenodd)$/,
  "stroke-linecap": /^(?:butt|round|square)$/,
  "stroke-linejoin": /^(?:miter|round|bevel)$/,
  gradientUnits: /^(?:objectBoundingBox|userSpaceOnUse)$/,
  patternUnits: /^(?:objectBoundingBox|userSpaceOnUse)$/,
  patternContentUnits: /^(?:objectBoundingBox|userSpaceOnUse)$/,
  spreadMethod: /^(?:pad|reflect|repeat)$/,
  preserveAspectRatio: /^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?: (?:meet|slice))?)$/,
};

/** 校验静态图形属性，仅允许图内引用，所有资源与执行入口均无法进入图片。 */
function isSvgAttribute(name: string, value: string) {
  if (name === "xmlns") return value === svgNamespace;
  if (name === "id") return /^[a-zA-Z][\w-]{0,63}$/.test(value);
  if (numberAttributes.has(name)) return /^[\d\s.,%+eE-]+$/.test(value);
  if (paintAttributes.has(name)) return /^(?:#[\da-fA-F]{3,8}|[a-zA-Z]+|(?:rgb|rgba|hsl|hsla)\([\d\s.,%+-]+\)|url\(#[a-zA-Z][\w-]{0,63}\))$/.test(value);
  if (name === "stop-opacity") return /^(?:0(?:\.\d+)?|1(?:\.0+)?|\d{1,3}%)$/.test(value);
  if (name === "clip-path") return /^url\(#[a-zA-Z][\w-]{0,63}\)$/.test(value);
  if (name === "d") return /^[MmZzLlHhVvCcSsQqTtAa\d\s.,+eE-]+$/.test(value);
  if (name === "points") return /^[\d\s.,+eE-]+$/.test(value);
  if (name === "transform" || name === "gradientTransform" || name === "patternTransform") {
    return /^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([\d\s.,+eE-]+\)\s*)+$/.test(value);
  }
  return enumAttributes[name]?.test(value) ?? false;
}

/** 校验并编码原创 SVG，返回可独立保存、预览和导出的图片地址；无效图形返回 null。 */
export function compilePaperSvg(raw: string): string | null {
  if (!raw.trim() || raw.length > paperSvgLimit || /<\?|<!/i.test(raw)) return null;
  const roots = parseFragment(raw).childNodes.filter((node) => !(node.nodeName === "#text" && "value" in node && !node.value.trim()));
  const root = roots[0];
  if (roots.length !== 1 || !root || !("tagName" in root) || root.tagName !== "svg") return null;
  let count = 0;
  /** 限制节点和嵌套数量，保持客户端校验与服务端编译的资源消耗一致。 */
  function valid(node: DefaultTreeAdapterTypes.ChildNode, depth: number): boolean {
    if (++count > 512 || depth > 20) return false;
    if (node.nodeName === "#text" && "value" in node) return !node.value.trim();
    if (!("tagName" in node) || node.namespaceURI !== svgNamespace || !tags.has(node.tagName)) return false;
    return node.attrs.every(({ name, value, namespace }) => (!namespace || (name === "xmlns" && namespace === "http://www.w3.org/2000/xmlns/")) && isSvgAttribute(name, value))
      && node.childNodes.every((child) => valid(child, depth + 1));
  }
  if (!valid(root, 0) || !root.attrs.some(({ name, value }) => name === "viewBox" && /^\s*[-\d.]+[ ,]+[-\d.]+[ ,]+[\d.]+[ ,]+[\d.]+\s*$/.test(value))) return null;
  // 独立 SVG 图片需要显式命名空间，解析器的序列化负责属性转义。
  if (!root.attrs.some(({ name }) => name === "xmlns")) root.attrs.push({ name: "xmlns", value: svgNamespace });
  return "data:image/svg+xml," + encodeURIComponent(serializeOuter(root));
}

/** 仅接收经过相同规则重新校验的 SVG 数据地址，避免保存入口绕过图形约束。 */
export function isPaperSvgDataUrl(value: string) {
  const prefix = "data:image/svg+xml,";
  if (!value.startsWith(prefix) || value.length > 90000) return false;
  try {
    return compilePaperSvg(decodeURIComponent(value.slice(prefix.length))) === value;
  } catch {
    return false;
  }
}
