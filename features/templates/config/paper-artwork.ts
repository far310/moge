import type { TemplateArtDirection } from "./template-art-catalog";

/** 按方向绘制纸面图案。深墨细节留在纸边，延伸到正文下方的形状使用浅色叠印。 */
export function createPaperArtwork(id: TemplateArtDirection, accent: string, ink: string, width: number, height: number) {
  /** 纸面构图共用 A4 坐标，导出时缩放至实际纸型。 */
  const fill = (d: string, color = accent, opacity = 1) => `<path d='${d}' fill='${color}' opacity='${opacity}'/>`;
  /** 细线可用于折线、裁切标记和浅色水印。 */
  const line = (d: string, color = ink, opacity = 1, weight = 1) =>
    `<path d='${d}' fill='none' stroke='${color}' opacity='${opacity}' stroke-width='${weight}'/>`;
  /** 网点与栅格使用平铺单元，图形范围由各方向的路径控制。 */
  const pattern = (size: number, tile: string, d: string) =>
    `<defs><pattern id='print' width='${size}' height='${size}' patternUnits='userSpaceOnUse'>${tile}</pattern></defs>${fill(d, "url(#print)")}`;
  /** 圆形几何与印刷网点使用同一 SVG 基元。 */
  const dot = (x: number, y: number, r: number, color = accent, opacity = 1) =>
    `<circle cx='${x}' cy='${y}' r='${r}' fill='${color}' opacity='${opacity}'/>`;
  /** 生成多道同心纹路，外圈用浅色经过版心。 */
  const rings = (x: number, y: number, count: number, step: number, opacity: number) =>
    Array.from({ length: count }, (_, index) =>
      `<circle cx='${x}' cy='${y}' r='${(index + 1) * step}' fill='none' stroke='${ink}' opacity='${opacity}'/>`).join("");

  /** 每款纸张使用自己的图形、比例及落点，支持相同画面在续页重复。 */
  function artwork() {
    switch (id) {
      // 海报从页边进入正文下方，以大面积淡印体现原有构成。
      case "diagonalPress":
        return fill("M0 375L337 0h106L0 494zM794 548L281 1123h-96l609-687z", accent, .16)
          + fill("M0 381L19 359v404L0 785zM794 540l-19 22v361l19-22z", ink)
          + line("M0 506L443 12M794 565L305 1123", accent, .45, 2);
      case "playbill":
        return fill("M0 0h794v1123H0zM775 1123V413a378 378 0 0 0-756 0v710z", "#C56657", .15)
          + line("M26 1123V421a371 371 0 0 1 742 0v702M38 1123V421a359 359 0 0 1 718 0v702", "#9B6053", .42, 2);
      case "risoDuotone":
        return dot(91, 790, 290, "#E47B70", .15) + dot(713, 652, 290, accent, .15)
          + pattern(7, dot(3, 3, .9, ink, .24), "M0 542Q221 650 125 1123H0zM794 312Q603 417 750 953h44z")
          + line("M8 750h28m-14-14v28M758 386h28m-14-14v28", ink, .6, 2);
      case "stubPoster":
        return fill("M0 0h29v1123H0z", accent, .16)
          + pattern(30, dot(14, 15, 2, ink, .45), "M0 0h24v1123H0z")
          + patternBarcode();
      case "steppedDeco":
        return line("M16 814V120h14V70h25V34h684v36h25v50h14v694M16 916v132h14v27h25v22h684v-22h25v-27h14V916", accent, .6, 2)
          + line("M397 1165L0 822m397 343L98 853m299 312L205 848m192 317L309 836m88 329V834m0 331 88-329m-88 329 192-317m-192 317 299-312m-299 312 397-343", accent, .23, 2);
      case "recordSleeve":
        return dot(787, 800, 305, accent, .17) + rings(787, 800, 22, 14, .20)
          + dot(787, 800, 65, accent, .22) + fill("M0 0h15v1123H0zM0 1050h35v73H0z", ink);
      // 贴纸分散到纸边，模切轮廓与章印使用不同位置。
      case "stickerSheet":
        return fill("M-42 380Q29 336 65 398L44 458Q3 513-39 469z", "#FFCA64", .52)
          + fill("M619 1123L680 1068Q705 1043 732 1061l62 36v26z", "#EB8374", .35)
          + line("M1 382Q25 373 42 403L23 461l-22 5m657 654 35-34q19-17 40-3l61 34M770 575l7-19 7 19 16 7-16 7-7 19-7-19-16-7z", ink, .56, 2);
      case "stampAlbum":
        return pattern(12, dot(6, 6, 1.4, accent, .47), "M8 0h26v1123H8zM760 0h26v1123h-26z")
          + line("M12 1056h89v56H12zM17 1061h79v46H17zM693 12h89v56h-89zM698 17h79v46h-79z", accent, .55, 2);
      case "washiNotes":
        return fill("M-12 282l72-18 10 30L0 323zM746 616l48-23v42l-39 18zM30 1111l161-34 8 31-72 15H32z", "#DBB36D", .44)
          + pattern(8, line("M0 8L8 0", accent, .2), "M0 282l61-16 7 29-68 25zM746 616l48-23v42l-39 18z");
      case "luggageTags":
        return fill("M0 536h52l48 39v51l-48 39H0zM705 1123v-37l35-30h54v67z", accent, .16)
          + line("M12 549h33l37 30v43l-37 30H12zm756 513 14 14v34h-59v-20z", accent, .43, 2)
          + dot(60, 600, 6, accent, .32);
      case "labelMaker":
        return fill("M0 20h22v1083H0zM772 880h22v223h-22z", ink)
          + pattern(18, line("M6 4h10m-10 4h6m-6 4h9", "#F4F8EA", .7), "M0 20h22v1083H0zM772 880h22v223h-22z");
      case "meritBadge":
        return fill("M695 1123l12-122 51 10 36 112-50-23z", "#C98C57", .25) + dot(767, 1016, 65, accent, .24)
          + rings(767, 1016, 2, 25, .40) + rings(14, 379, 2, 20, .30);
      // 新粗野主义以硬边、偏移、网格和墨痕区分纸张。
      case "blockManifest":
        return fill("M0 0h20v747H0zM774 380h20v743h-20z", ink)
          + fill("M0 420h101v331H0zM590 813h204v310H590z", accent, .35)
          + line("M23 411h84v353H23M575 1123V799h195", ink, .34, 3);
      case "concreteIndex":
        return fill("M0 0h123v1123H0zM608 952h186v171H608z", accent, .13)
          + fill("M0 0h18v1123H0zM776 952h18v171h-18z", ink, .9)
          + line("M22 280h81M22 533h81M22 786h81M608 966h186", ink, .35, 3);
      case "hazardGrid":
        return pattern(20, line("M0 20L20 0M10 30L30 10M-10 10L10-10", ink, .85, 3),
          "M0 0h20v572H0zM774 471h20v652h-20z")
          + fill("M0 598l401 525H276L0 760zM794 0v91L681 0z", accent, .30);
      case "xeroxDispatch":
        return pattern(8, line("M0 2h3m1 4h4m-7 1h1", ink, .26), "M0 124l46 46 27 752H0zM794 0v1123H630l118-174 7-636z")
          + line("M11 0l7 1123M783 0l-4 1123", ink, .54, 4);
      case "blockReceipt":
        return pattern(28, line("M0 0h28M0 0v28", accent, .25, 2), "M0 0h31v1123H0zM675 851h119v272H675z")
          + line("M18 182v762M776 24v874M18 1099h758", ink, .54, 2);
      case "strikeBoard":
        return fill("M0 914L166 627l29 44L0 1008zM794 235L556 648l61-4 177-306z", accent, .40)
          + fill("M0 769l21-37v220L0 989zM794 247l-20 35v206l20-35z", ink);
      // 动画背景延续各自的场景深度，远景从底部或侧面淡入。
      case "meadowCel":
        return dot(639, 245, 134, "#ECCB77", .21)
          + fill("M0 815Q145 764 278 821T529 796Q651 711 794 778v345H0z", "#B6CDB5", .35)
          + fill("M0 953Q173 792 374 929T794 904v219H0z", "#769D8D", .23)
          + fill("M0 1063Q234 961 452 1037T794 1015v108H0z", "#527C6A", .28);
      case "nightCel":
        return fill("M0 0h794v20H0zM0 20h21v1103H0zM773 20h21v1103h-21z", ink, .92)
          + dot(669, 313, 75, "#F7CE91", .32)
          + fill("M0 922l89-80 79 33 122-110 105 83 146-54 108 68 145-89v350H0z", "#555F84", .16)
          + fill("M0 1028q164-95 285-29t268-15q115-47 241-31v170H0z", "#555979", .20);
      case "keyFrames":
        return line("M17 12h760v1099H17zM17 374l760-20M17 746l760-20", accent, .36, 2)
          + fill("M0 374l794-20v11L0 385zM0 746l794-20v11L0 757z", accent, .09);
      case "colorScript":
        return dot(664, 803, 171, "#F0B080", .23) + fill("M0 704Q169 676 322 756T794 718v405H0z", "#DB9D94", .16)
          + fill("M0 936Q187 786 399 930T794 907v216H0z", "#72779D", .22);
      case "celArchive":
        return rings(18, 847, 8, 28, .16) + line("M18 12v1099M776 12v1099M7 560h22m736 0h22M6 847h248", accent, .42, 2);
      case "skylineCel":
        return pattern(30, line("M0 0h30M0 0v30", ink, .19, 2), "M0 0h32v1123H0zM691 360h103v763H691z")
          + fill("M0 1123v-95h54v-47h36v24h59v-75h34v138h76v-32h76v87zM467 1123v-81h51v-48h42v-76h32v116h57v-75h47v37h44v-116h54v243z", "#5EAFAF", .30);
      // 漫画的页边分别采用网点、分镜边线和张力斜线。
      case "screenCloud":
        return pattern(7, dot(3, 3, 1.4, "#131313", .45), "M0 154q97 19 40 133q40 63-40 145zM794 636q-95 24-49 115q-44 93 49 166z")
          + line("M0 151q99 20 40 136q39 65-40 145M794 636q-95 24-49 115q-44 93 49 166", ink, .40, 2);
      case "nibSequence":
        return line("M14 8h766l-10 341-756 35zM14 394l756-35v368l-756 32zM14 770l756-31 10 370H14z", ink, .52, 2)
          + fill("M14 384l756-35v10L14 394zM14 759l756-32v12L14 770z", ink, .09);
      case "jojoPanels":
        return fill("M0 158l118 205L0 223zM794 665l-136 240 136-159zM794 872l-102 137 102-50z", accent, .43)
          + line("M0 172l111 192M0 198l99 163M0 239l89 127M794 679L671 891M794 717L680 890M794 878l-82 124", ink, .42, 2);
      case "inkSpread":
        return fill("M0 0h19v1123H0zM775 0h19v1123h-19z", ink)
          + line("M24 15h746v1093H24zM24 745h746", ink, .34, 2);
      case "fourPanel":
        return line("M15 14h764v1095H15zM15 286h764M15 560h764M15 834h764", accent, .35, 2)
          + fill("M15 14h19v21H15zM15 286h19v21H15zM15 560h19v21H15zM15 834h19v21H15z", accent, .60);
      case "toneProof":
        return pattern(7, dot(3, 3, 1.1, accent, .5), "M0 0h31v1123H0zM688 593h106v530H688z")
          + line("M9 28h35m-17-17v35m714 1043h36m-18-18v36", ink, .50, 2);
      case "speechNote":
        return fill("M794 648q-128 0-128 91 0 49 61 73l-42 55 73-45h36z", accent, .13)
          + line("M794 648q-128 0-128 91 0 49 61 73l-42 55 73-45h36", accent, .33, 2);
      case "splashPage":
        return fill("M0 0h19v1123H0zM775 0h19v1123h-19z", ink)
          + fill("M0 506l246 617H0zM794 78L650 0h144z", "#E7C479", .32);
      // 实验方向将参数图形延展到页边及下半页，正文下方降低墨色对比。
      case "moire":
        return rings(785, 679, 24, 14, .18) + rings(746, 725, 24, 14, .13)
          + fill("M0 0h12v1123H0z", ink) + fill("M0 295h12v329H0zM782 671h12v379h-12z");
      case "contour":
        return Array.from({ length: 12 }, (_, index) => {
          const y = 276 + index * 43;
          return line(`M794 ${y}C654 ${y - 120} 585 ${y + 65} 654 ${y + 120}S740 ${y + 240} 582 ${y + 326}`, accent, .34, 1.4);
        }).join("") + line("M18 14v1095m-7-147h16m-16-390h16m-16-380h16", accent, .68, 2);
      case "oscilloscope":
        return pattern(24, line("M0 0h24M0 0v24", ink, .27, 2), "M0 0h32v1123H0zM658 535h136v588H658z")
          + line("M781 0v225l-8 15 15 17-20 31 13 35v192l-10 29 17 27-12 32 5 22v173l-12 40 18 30-6 28v251", ink, .58, 2);
      case "vanishing":
        return Array.from({ length: 16 }, (_, index) => line(`M794 438L${index * 59 - 90} 1123`, ink, .18)).join("")
          + line("M0 823h794M0 907h794M0 1007h794M0 1110h794", accent, .55);
      case "prismPrint":
        return fill("M0 424l384 699H214L0 704z", "#63A8AA", .22)
          + fill("M794 443L391 1123h140l263-410z", accent, .27)
          + fill("M794 700l-212 423h130l82-179z", "#EBCB65", .36);
      case "scanFilm":
        return fill("M0 0h23v1123H0zM771 0h23v1123h-23z", ink)
          + pattern(28, `<rect x='5' y='5' width='13' height='15' rx='2' fill='#E7C479'/>`, "M0 0h23v1123H0zM771 0h23v1123h-23z")
          + line("M23 265h748M23 550h748M23 835h748", ink, .20, 2);
      case "mottoStripe":
        return line("M17 30V17h34m692 0h34v13M17 1093v13h34m692 0h34v-13", ink, .55, 1.5)
          + line("M17 87v942m760-942v942M48 1099h190", ink, .22);
      default:
        return undefined;
    }
  }

  /** 票根底部的条码限定在页边。 */
  function patternBarcode() {
    return Array.from({ length: 35 }, (_, index) => {
      const x = 518 + index * 7;
      return line(`M${x} 1106v12`, ink, .70, 1 + index % 4);
    }).join("");
  }

  const graphic = artwork();
  return graphic && `<svg viewBox='0 0 ${width} ${height}'><g transform='scale(${width / 794} ${height / 1123})'>${graphic}</g></svg>`;
}
