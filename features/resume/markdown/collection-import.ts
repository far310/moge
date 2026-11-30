/** 常见章节名及 OCR 变体，用于恢复平台原生 Markdown 层级。 */
const sectionTitle =
  /^(?:基本(?:情况|信息)|个人信息|联系(?:方式|我)|教育(?:背景|经历)|工作(?:经历|经验)|实习经历|项目经历|校园经历|校内实践|实践经历|职业技能|专业技能|技能(?:特长|证书)?|技能和证书|荣誉(?:证书|奖项)?|所获奖项|获奖情况|奖项荣誉|自我评价|个人优势|求职意向|兴趣爱好|语言水平|计算机水平|毕业论文|自荐信|个人资料|个人能力|主修课程|教育背景|工作经验|Education(?: Background)?|Work(?: Experience)?|Internship Experience|Campus Activities|Skills?(?: & Certificates)?|Awards?|About Me|Personal Information|Contact(?: Me| Information)?|Experience|Education|Work|PERSONAL RESUME|PRO SKILLS|PRO|CERTIFICATE)$/i;

/** 图集常见的装饰性抬头，放在正文中会破坏平台纸面层级。 */
const genericTitle =
  /^(?:求职简历|个人简历|简历|resume|personal resume|me|.*简历模板(?:专用|设计)?)$/i;

/** 删除 OCR 识别出的边框、图标和装饰符号，保留字段及其正文。 */
function cleanCollectionText(value: string) {
  return value
    .replace(/^(?:<<<|>>>|[>＞●◎○◉◇◆□■△▽✓✔★☆心配圖凶目])+\s*/, "")
    .replace(/^[A-Z](?=(?:工作|教育|技能|个人|自我|求职|基本|联系))/, "")
    .replace(/^(?:C|息)(?=(?:手机|邮箱))/, "")
    .replace(/王修课程/g, "主修课程")
    .replace(
      /\s+(?:PERSONAL INFO|PERSONAL INFORMATION|EDUCATION|EXPERIENCE|SKILLS?|AWARD|ABOUT(?: ME)?|CONTACT(?: ME)?|EVALUATION|SELF(?: EVALUATION)?)$/i,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();
}

/** 清理 OCR 常见的标题装饰、双语尾注和断开的标题空格。 */
function normalizeHeading(value: string) {
  return cleanCollectionText(value)
    .replace(/^[\s<《「『【\[（(]+/, "")
    .replace(/[>》」』】\]）)\s]+$/, "")
    .trim();
}

/** 判断字段是否是章节名，较宽松地兼容 OCR 装饰和中英混排。 */
function isSectionTitle(value: string) {
  const heading = normalizeHeading(value);
  return heading.length <= 48 && sectionTitle.test(heading);
}

/** 折叠 OCR 重复采集的完整字段块，避免同一段经历在纸面上重复出现。 */
function collapseRepeatedFields(values: string[]) {
  const result: string[] = [];
  let index = 0;
  while (index < values.length) {
    let collapsed = false;
    for (
      let length = Math.min(10, Math.floor((values.length - index) / 2));
      length >= 2;
      length -= 1
    ) {
      const first = values.slice(index, index + length);
      const second = values.slice(index + length, index + length * 2);
      if (
        first.length === length &&
        first.every((value, offset) => value === second[offset])
      ) {
        result.push(...first);
        index += length;
        while (
          index + length <= values.length &&
          first.every((value, offset) => value === values[index + offset])
        ) {
          index += length;
        }
        collapsed = true;
        break;
      }
    }
    if (!collapsed) {
      result.push(values[index]);
      index += 1;
    }
  }
  return result;
}

/** 将图集编号文本整理成普通 Markdown，页码和编号仅作为采集标记移除。 */
export function normalizeCollectionMarkdown(
  source: string,
  fallbackTitle: string,
) {
  const fields: string[] = [];
  let current = "";
  const flush = () => {
    const value = cleanCollectionText(current.replace(/[ \t]*\n[ \t]*/g, " "));
    if (value) fields.push(value);
    current = "";
  };

  for (const rawLine of source.replace(/\r/g, "").split("\n")) {
    const line = rawLine.trim();
    if (
      !line ||
      /^#{1,3}\s*第\s*\d+\s*页\s*#*$/.test(line) ||
      /^第\s*\d+\s*页$/.test(line)
    )
      continue;
    const marker = /^【\d+】\s*(.*)$/.exec(line);
    if (marker) {
      flush();
      current = marker[1];
    } else if (current) {
      current += "\n" + line;
    }
  }
  flush();
  const normalizedFields = collapseRepeatedFields(fields);

  const title = cleanCollectionText(fallbackTitle).replace(
    /^页(?=简历模板)/,
    "",
  );
  const body: string[] = [];
  let sectionLines: string[] = [];
  let pendingHeading = "";
  let lastValue = "";
  const flushSection = () => {
    if (!sectionLines.length) return;
    const content = sectionLines.join("\n");
    body.push(pendingHeading ? `## ${pendingHeading}\n\n${content}` : content);
    sectionLines = [];
    pendingHeading = "";
  };
  for (let index = 0; index < normalizedFields.length; index += 1) {
    let value = cleanCollectionText(normalizedFields[index]);
    if (!value) continue;
    if (/^(?:[•·●◎○◉◇◆□■△▽✓✔★☆])+$/.test(value)) continue;
    if (genericTitle.test(value)) continue;
    if (value === lastValue) continue;
    lastValue = value;
    const combined = cleanCollectionText(
      `${value}${normalizedFields[index + 1] || ""}`,
    );
    if (isSectionTitle(combined) || genericTitle.test(combined)) {
      value = combined;
      index += 1;
    }
    if (isSectionTitle(value)) {
      flushSection();
      pendingHeading = normalizeHeading(value);
      continue;
    }
    const splitLabel = /^(姓|电|邮|学|专)\s*[：:]?$/i.exec(value);
    const nextValue = cleanCollectionText(normalizedFields[index + 1] || "");
    const labelContinuation =
      splitLabel && /^(?:名|话|箱|历|业)(?:\s*[：:]|$)/.test(nextValue);
    if (splitLabel && labelContinuation) {
      value = `${splitLabel[1]}${nextValue}`;
      index += 1;
    }
    const normalized = value
      .replace(/^(?:[>＞•·●◎○◉✓✔*]+)\s*/, "- ")
      .replace(/^。\s*/, "- ")
      .replace(/^[、，]\s*/, "- ");
    sectionLines.push(normalized);
  }
  flushSection();
  return [`# ${title}`, ...body].join("\n\n").trim();
}
