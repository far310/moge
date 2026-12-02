import type { TemplateArtDirection } from "./template-art-catalog";

/** 在 240 × 160 的透明画幅内绘制印刷母版；正文、姓名始终由编辑器独立排版。 */
const plum = "#472D47", coal = "#232621", ivory = "#FFF4DA", coral = "#EF795C";
/** 纸张裁片与直线使用同一套静态路径，供页脚、版头和缩略图复用。 */
function cut(d: string, fill: string) { return `<path d='${d}' fill='${fill}'/>`; }
/** 线描保留开口轮廓，可在母版缩小时辨认。 */
function line(d: string, color: string, width = 2) { return `<path d='${d}' stroke='${color}' stroke-width='${width}' fill='none'/>`; }
/** 圆形用于套色、徽章或唱片圆心。 */
function disc(x: number, y: number, r: number, fill: string) { return `<circle cx='${x}' cy='${y}' r='${r}' fill='${fill}'/>`; }
/** 环形线分别模拟唱片沟槽、邮戳和套印定位圈。 */
function rings(x: number, y: number, radii: number[], color: string) {
  return radii.map(r => `<circle cx='${x}' cy='${y}' r='${r}' stroke='${color}' fill='none' stroke-width='2'/>`).join("");
}
/** 两层山体、迂回小径及积云组成原创动画远景，可按镜头改变时间与气候。 */
function valley(sky: string, far: string, near: string, light: string) {
  return cut("M0 0h240v160H0z", sky) + disc(163, 40, 18, light)
    + cut("M15 45q4-8 13-7 4-13 17-11 13 0 16 11 8-2 17 7z M171 64q7-8 14-7 5-12 17-9 7 0 11 8 8-1 16 8z", ivory)
    + cut("M0 98q27-13 48-33 10-9 18-3l47 32q22 9 44-5l44-30q15-9 39 5v96H0z", far)
    + cut("M0 114q59-27 105-8 39 17 73 0 28-17 62-18v72H0z", near)
    + cut("M105 160q58-20 34-28-26-8 4-15-16 7 4 11 44 10-10 32z", light);
}
/** 漫画聚焦线保留中央空格，使用长短交错的实心楔形。 */
const impact = cut("M0 0l82 52L22 0zM60 0l40 44L78 0zM127 0l-4 38L143 0zM202 0l-48 53L223 0zM240 22l-69 45 69-22zM240 89l-60-7 60 24zM240 160l-77-64 45 64zM145 160l-9-53-8 53zM31 160l63-61-82 61zM0 102l80-23-80 8z", plum);
/** 菱形网点控制节点数，生成后的纸面仍通过编辑器的静态 SVG 校验。 */
const dots = Array.from({ length: 5 }, (_, y) => Array.from({ length: 8 }, (_, x) =>
  disc(20 + 24 * x + 8 * (y % 2), 20 + 24 * y, 2 + x / 2, plum)).join("")).join("");
const stamp = rings(122, 80, [44, 53], "#963F39") + line("M8 90q32-17 62-1t58 0m-120 12q32-17 62-1t58 0m-120 12q32-17 62-1t58 0", "#963F39", 3);
const tape = cut("M12 46l10 4 4-7 7 5 156-25 8 6-2 10 5 7-5 8 6 8-170 30-10-6 2-10-7-6z", "#76A895");
const chevron = cut("M0 124l83-96h39l-84 96zm65 0l83-96h39l-84 96zm65 0l83-96h27v14l-72 82z", coal);
const panels = cut("M9 10h129l-26 135H9zm143 0h79v57h-90zm-14 70h93v65H124z", plum)
  + cut("M16 17h112l-24 121H16zm141 0h67v43h-76zm-13 70h80v51h-91z", ivory);
/** 目录中的各款插画使用独立母版，缺省方向继续使用原有版头。 */
export const illustratedPrints = {
  // 集中线用不等长实心笔锋围出白边，中心的纸飞机以折痕交代方向。
  penBurst: Array.from({ length: 60 }, (_, i) => {
    const tip = 41 + (i * 13 % 34);
    return `<g transform='translate(120 80) scale(1.5 1) rotate(${i * 6})'>${cut(`M${tip} 0L148 -2l0 4z`, "#141414")}</g>`;
  }).join("") + line("M39 87q-15-16 4-25-3-15 17-17 8-20 27-9m68 65q10 16 22 4 15 5 17-9 20-2 14-18", "#121212", 2)
    + cut("M71 79l101-38-37 60-19-11-18 17 2-23z", "#141414") + cut("M81 79l78-30-56 33zm23 6 50-32-37 33 17 10 25-42-55 47z", "#FFFFFF"),
  screenCloud: Array.from({ length: 9 }, (_, row) => Array.from({ length: 12 }, (_, col) =>
    disc(8 + col * 19 + row % 2 * 7, 7 + row * 18, 0.8 + (11 - col) * 0.26, "#222222")).join("")).join("")
    + cut("M33 87q-17-24 9-35 3-25 34-23 19-25 47-8 32-13 48 10 33-4 36 23 32 19 9 44-1 26-31 23-22 26-49 10-28 16-50-2l-36 17 9-21q-32 0-26-38z", "#171717")
    + cut("M38 85q-15-22 9-30 3-24 32-21 17-24 45-8 33-13 44 10 32-5 35 21 29 18 9 37 0 28-29 22-21 27-47 10-29 16-49-2l-28 13 7-17q-33 1-28-35z", "#FFFFFF"),
  nibSequence: line("M6 17h75L54 143H6zM89 17h76l-26 126H62zm84 0h61v126h-87z", "#111111", 3)
    + cut("M13 104l40-24-9 20-10-4-10 11 2-11zm70-20 58-34-12 30-16-5-13 16 2-15zm81-17 61-40-11 38-18-9-18 19 5-18z", "#141414")
    + line("M12 116l16-9m-17 16 22-14m42-10 25-13m50 6 28-16m-23 24 31-20", "#222222", 1.5),
  diagonalPress: disc(164, 67, 55, ivory) + cut("M6 156L155 0h46L53 156z", coal) + cut("M87 156L226 15v20L107 156z", coal),
  playbill: cut("M20 157V81a100 100 0 0 1 200 0v76z", "#C56657") + cut("M46 157V86a74 74 0 0 1 148 0v71z", "#EDC68D") + cut("M65 157V91a55 55 0 0 1 110 0v66z", "#423445") + line("M36 157V84a84 84 0 0 1 168 0v73", ivory),
  risoDuotone: disc(117, 80, 71, "#E47B70") + disc(151, 77, 58, "#447E94") + cut("M98 102q25-69 85-65 19 36-4 73-40 46-81-8z", "#43476B") + line("M19 31h24m-12-12v24m154 91h24m-12-12v24", coal),
  stubPoster: cut("M10 28h220v34a13 13 0 0 0 0 26v43H10V88a13 13 0 0 0 0-26z", "#D5E4C9") + line("M155 30v10m0 7v10m0 7v10m0 7v10m0 7v10m0 7v12", "#315C50") + rings(80, 80, [19, 27, 35], "#315C50") + line("M174 51v55m6-55v55m11-55v55m7-55v55m12-55v55", coal, 4),
  steppedDeco: cut("M16 121V70h20V50h19V31h24V17h82v14h24v19h19v20h20v51l-104 31z", "#274C4A") + line("M25 78l95 66-77-85m77 85L62 40m58 104L85 28m35 116V23m0 121l35-116m-35 116l58-104m-58 104l77-85m-77 85l95-66", "#E6C283", 3),
  recordSleeve: disc(140, 80, 79, "#393B42") + rings(140, 80, [38, 48, 57, 68, 75], "#8D8A85") + disc(140, 80, 26, "#F7B96A") + disc(140, 80, 5, coal) + cut("M12 136l58-48v60H12z", "#E37D6D"),
  stickerSheet: tape + `<g transform='rotate(9 157 95)'>${disc(159, 92, 48, ivory)}${disc(159, 92, 42, coral)}${line("M134 92h49m-18-15 18 15-18 15", coal, 6)}</g>`,
  stampAlbum: stamp, washiNotes: tape + cut("M62 105l141-14 5 20-142 15z", "#EAC484"),
  luggageTags: cut("M30 55l27-23 142 6-3 85-142-7-24-26z", "#E8AE72") + disc(59, 73, 7, ivory) + line("M83 64l91 4m-93 13 57 3", coal, 4),
  labelMaker: cut("M17 33h153v33H17zm40 48h166v38H57z", coal) + line("M37 50h99m-58 50h104", ivory, 5),
  meritBadge: cut("M78 83l-12 62 32-19 19 22 8-65zm44 1 5 66 22-25 29 11-16-55z", coral) + disc(121, 67, 47, "#D9B55D") + rings(121, 67, [35], ivory),
  blockManifest: cut("M35 44h109v41h64v55H35z", coal) + cut("M25 31h109v41h64v55H25z", ivory) + line("M25 31h109v41h64v55H25z", coal, 6),
  concreteIndex: cut("M22 22h45v116H22zm56 38h136v21H78zm0 38h96v21H78z", coal),
  hazardGrid: chevron, xeroxDispatch: cut("M14 40l185-28 4 12L19 52zm7 23 190-19 2 47L24 110zm5 59 158-12 1 14-158 12z", coal),
  blockReceipt: line("M13 25h212v110H13zM13 56h212M13 87h212M13 110h212M140 25v110", coal, 5),
  strikeBoard: cut("M8 124L80 35h34l-74 89zm70 0l71-89h34l-74 89z", "#FFB061") + line("M174 109h52", ivory, 9),
  meadowCel: valley("#C4E4DF", "#9CB89B", "#567C67", "#F8E9BB"),
  nightCel: valley("#434863", "#605D79", "#353B50", "#EFC791") + line("M0 130h240M58 0v160m127-160v160", "#222735", 6),
  keyFrames: panels + line("M30 119q19-65 73-88m57 13 37-16m-56 94 65-32", "#5A8D9A", 3),
  colorScript: valley("#E9AD90", "#A58498", "#606885", "#F8D49F"),
  celArchive: rings(121, 79, [32, 54, 68], "#77839B") + line("M17 80h206M121 7v145m-70-34 126-75", "#77839B"),
  skylineCel: cut("M0 136V93h24V77h20v34h16V45h26v61h16V67h21v39h22V24h26v70h18V58h23v44h28v34z", "#63ABA6") + line("M0 144h240m-83-120V9", "#C7E4D9", 3),
  jojoPanels: impact + cut("M74 90l64-61-12 37 43-12-69 82 13-42z", "#BE526E") + line("M75 107l36-38", ivory, 4),
  inkSpread: panels, fourPanel: line("M14 20h212v120H14zM120 20v120M14 80h212", plum, 6),
  toneProof: dots, speechNote: cut("M20 68q0-43 97-43t98 44q0 40-96 42l-45 26 9-28Q20 104 20 68z", plum) + cut("M27 67q0-34 90-35t91 37q0 34-91 35l-30 17 6-18Q27 99 27 67z", ivory),
  splashPage: cut("M0 0h240v160H0z", "#E7C479") + impact,
} satisfies Partial<Record<TemplateArtDirection, string>>;

/** 返回指定方向的插画片段，历史目录项没有印版时交由既有纸面样式处理。 */
export function getIllustratedPrint(id: TemplateArtDirection) {
  return Object.hasOwn(illustratedPrints, id) ? illustratedPrints[id as keyof typeof illustratedPrints] : undefined;
}
