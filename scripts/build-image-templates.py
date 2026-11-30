"""从逐图筛选清单生成独立纸面 CSS 和 Markdown 所需的几何参数，只分析像素。"""

from collections import Counter
from pathlib import Path
from statistics import median
import json

from PIL import Image
from resume_decorations import ARTWORK, COLUMN_CSS_MOTIFS, column_decoration_css, draw_decoration

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "server/services/templates/collection"
# 文件名使用平台模板 ID，与模板目录的读取规则一致。
PAPER_STYLES = ROOT / "components/business/resume/styles/paper/templates"
DECORATIONS = ROOT / "public/templates/decorations"
TARGET_WIDTH = 794
TARGET_HEIGHT = 1123


def color(rgb):
    """将 RGB 样本写成纸面允许的十六进制颜色。"""
    return "#%02x%02x%02x" % rgb


def luma(rgb):
    """用人眼感知的相对明度区分深浅底色。"""
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]


def dominant(samples, fallback=(255, 255, 255)):
    """按色块量化以抵抗 JPEG 噪声，返回占比最高色块的真实颜色。"""
    values = list(samples)
    if not values:
        return fallback
    groups = Counter(tuple(n // 16 for n in rgb) for rgb in values)
    key, _ = groups.most_common(1)[0]
    return tuple(round(median(channel)) for channel in zip(*[
        rgb for rgb in values if tuple(n // 16 for n in rgb) == key
    ]))


def pixels(image, bounds):
    """在比例坐标区域均匀取样，保留每张图纸面的综合色调。"""
    w, h = image.size
    x, y, right, bottom = bounds
    return (image.getpixel((i, j))
            for j in range(int(y * h), int(bottom * h), 3)
            for i in range(int(x * w), int(right * w), 3))


def contrast(accent, background):
    """在浅底上加深强调色，保证主题色可用作文字。"""
    if luma(background) < 110:
        return (248, 250, 252)
    if luma(accent) > 130:
        factor = 130 / luma(accent)
        return tuple(round(n * factor) for n in accent)
    return accent


def clamp(value, low, high):
    """将来自图片的比例约束到平台组件支持的尺寸。"""
    return max(low, min(value, high))


def longest_run(values, threshold, tolerant=1):
    """寻找一条规则直线的最大像素跨度，允许 JPEG 带来的窄断口。"""
    first = last = -1
    runs = []
    for i, value in enumerate(values):
        if value > threshold:
            continue
        if i - last > tolerant + 1 or first < 0:
            if first >= 0:
                runs.append((first, last + 1))
            first = i
        last = i
    if first >= 0:
        runs.append((first, last + 1))
    return max(runs, key=lambda run: run[1] - run[0], default=(0, 0))


def group_axis(lines):
    """同一条粗线通常占据相邻像素，折叠为一个表格轴。"""
    groups = []
    for position, start, end in lines:
        if groups and position - groups[-1][-1][0] <= 3:
            groups[-1].append((position, start, end))
        else:
            groups.append([(position, start, end)])
    return [
        (round(median(line[0] for line in group)),
         min(line[1] for line in group), max(line[2] for line in group))
        for group in groups
    ]


def extract_grid(source, threshold=241, tolerance=3):
    """按横竖连贯线的交点重建矩形单元格和跨格，返回 A4 列宽与行高。"""
    image = source.convert("L")
    image.thumbnail((480, 680))
    w, h = image.size
    values = list(image.tobytes())
    rows = [values[y * w:(y + 1) * w] for y in range(h)]
    columns = list(zip(*rows))
    horizontal = [(y, *longest_run(row, threshold, tolerance)) for y, row in enumerate(rows)]
    wide = group_axis([line for line in horizontal
                       if .06 * h < line[0] < .95 * h and line[2] - line[1] > .56 * w])
    if len(wide) < 3:
        return None
    left = round(median(line[1] for line in wide))
    right = round(median(line[2] for line in wide)) - 1
    top, bottom = wide[0][0], wide[-1][0]
    if bottom - top < h * .45:
        return None
    marked_y = group_axis([line for line in horizontal
                            if top <= line[0] <= bottom and line[2] - line[1] > .20 * w])
    marked_x = []
    for x in range(left + 5, right - 4):
        start, end = longest_run(columns[x][top:bottom + 1], threshold + 1, tolerance - 1)
        if end - start >= 25 and any(abs(top + start - y) <= 3 for y, _, _ in marked_y):
            marked_x.append((x, top + start, top + end))
    xs = [left, *(line[0] for line in group_axis(marked_x)), right]
    ys = sorted({top, bottom, *(line[0] for line in marked_y
                              if top + 7 < line[0] < bottom - 7)})
    xs = [x for i, x in enumerate(xs) if not i or x - xs[i - 1] > 4]
    ys = [y for i, y in enumerate(ys) if not i or y - ys[i - 1] > 5]
    if not (3 <= len(xs) <= 17 and 5 <= len(ys) <= 31):
        return None
    if any(b - a < 7 for a, b in zip(xs, xs[1:])):
        return None

    def has_rule(axis, pos, start, end):
        """查找单个单元格边界上的线，忽略相邻文字像素。"""
        center = range(start + 2, end - 2)
        return bool(center) and max(
            sum(axis[p][index] <= threshold + 2 for index in center)
            for p in range(max(0, pos - 1), min(len(axis), pos + 2))
        ) >= len(center) * .72

    width, height = len(xs) - 1, len(ys) - 1
    if not all(has_rule(columns, edge, top, bottom) for edge in (xs[0], xs[-1])):
        return None
    occupied = set()
    tiles = []
    for row in range(height):
        line = []
        for col in range(width):
            if (row, col) in occupied:
                continue
            end_col = col + 1
            while end_col < width and not has_rule(columns, xs[end_col], ys[row], ys[row + 1]):
                end_col += 1
            end_row = row + 1
            while end_row < height and not any(
                has_rule(rows, ys[end_row], xs[ix], xs[ix + 1]) or (end_row, ix) in occupied
                for ix in range(col, end_col)
            ):
                end_row += 1
            if any((r, c) in occupied for r in range(row, end_row) for c in range(col, end_col)):
                return None
            occupied.update((r, c) for r in range(row, end_row) for c in range(col, end_col))
            line.append([col, end_col - col, end_row - row])
        tiles.append(line)
    if sum(len(line) for line in tiles) < 12:
        return None
    return {
        "columns": [round((b - a) * TARGET_WIDTH / w) for a, b in zip(xs, xs[1:])],
        "rows": [[round((ys[i + 1] - ys[i]) * TARGET_HEIGHT / h), line] for i, line in enumerate(tiles)],
        "left": round(xs[0] * TARGET_WIDTH / w),
        "top": round(ys[0] * TARGET_HEIGHT / h),
    }


def appearance(source, kind):
    """从实心色块和版心范围提取各图独有的主题、页眉和栏位参数。"""
    image = source.convert("RGB")
    image.thumbnail((240, 340))
    w, h = image.size
    paper = dominant(pixels(image, (.37, .27, .71, .91)))
    left = dominant(pixels(image, (.08, .27, .21, .84)), paper)
    right = dominant(pixels(image, (.79, .27, .92, .84)), paper)
    colored = [rgb for rgb in pixels(image, (.025, .03, .975, .97))
               if max(rgb) - min(rgb) >= 25 and 40 < luma(rgb) < 203]
    # 表格上的照片颜色不参与标题取色，纸面表格以中性色为主。
    accent = (55, 59, 65) if kind in "tg" else dominant(colored, (55, 59, 65))
    border_y = []
    header_bottom = 0
    for y in range(round(.02 * h), round(.96 * h)):
        row = [image.getpixel((x, y)) for x in range(round(.08 * w), round(.92 * w))]
        fill = dominant(row)
        portion = sum(sum(abs(a - b) for a, b in zip(rgb, fill)) < 31 for rgb in row) / len(row)
        if portion > .7 and luma(fill) < 222:
            if y < h * .25:
                border_y.append((y, fill))
            if y < h * .25 and y - header_bottom <= (h * .14 if not header_bottom else 4):
                header_bottom = y
    header_color = dominant((fill for y, fill in border_y if y <= header_bottom + 4), accent)
    header_height = clamp(round(header_bottom * TARGET_HEIGHT / h), 115, 240) if kind in "ha" else 0
    side = left if kind == "l" else right
    side_difference = sum(abs(a - b) for a, b in zip(side, paper))
    split = {"l": 29, "r": 70, "d": 46, "a": 69}.get(kind, 50)
    if kind in "lra" and side_difference >= 20:
        profile = []
        for x in range(round(.14 * w), round(.87 * w)):
            fill = dominant(image.getpixel((x, y)) for y in range(round(.24*h), round(.83*h), 5))
            profile.append((x, sum(abs(a - b) for a, b in zip(fill, side)) <= 24))
        candidates = [x for x, same in profile if same and (.18 * w <= x <= .80 * w)]
        if candidates:
            boundary = max(candidates) if kind == "l" else min(candidates)
            if kind == "l" and boundary < w * .49:
                split = clamp(round(100 * boundary / w), 21, 44)
            if kind in "ra" and boundary > w * .5:
                split = clamp(round(100 * boundary / w), 56, 79)
    ink = [rgb for rgb in pixels(image, (.12, .2, .88, .88))
           if luma(rgb) < 183 and max(rgb) - min(rgb) < 38]
    body_ink = dominant(ink, (42, 45, 49))
    if luma(body_ink) > 106:
        body_ink = (54, 57, 61)
    edge = dominant(pixels(image, (.015, .24, .055, .82)), paper)
    if edge == paper or sum(abs(a - b) for a,b in zip(edge, paper)) < 36:
        edge = None
    header_rules = [(y, rgb) for y, rgb in border_y
                    if h * .06 < y < h * .17 and max(rgb) - min(rgb) > 18]
    divider = dominant((rgb for _, rgb in header_rules)) if header_rules else None
    return paper, accent, body_ink, header_color, header_height, side, split, edge, divider


def table_frame(source):
    """读取较淡或描边不完整的表格的大致边缘与行距，以便调整可编辑表单尺寸。"""
    image = source.convert("L")
    image.thumbnail((410, 580))
    w, h = image.size
    values = image.tobytes()
    lines = []
    for y in range(round(.06 * h), round(.96 * h)):
        left, right = longest_run(values[y * w:(y + 1) * w], 246, 4)
        if right - left >= w * .55:
            lines.append((y, left, right))
    groups = group_axis(lines)
    if not groups:
        return None
    left = round(median(row[1] for row in groups) * TARGET_WIDTH / w)
    top = round(groups[0][0] * TARGET_HEIGHT / h)
    height = round((groups[-1][0] - groups[0][0]) * TARGET_HEIGHT / h)
    return {"left": left, "top": top, "height": height}


def uses_css_decoration(key, kind, decoration):
    """几何双栏装饰由 CSS 绘制，已核对的插画裁片继续使用独立素材。"""
    return kind in "lrda" and decoration in COLUMN_CSS_MOTIFS and key not in ARTWORK


def format_css(key, code, palette, grid, frame, decoration):
    """使用平台纸面选择器输出一套完整样式，保留配色、分栏和表格各自的控制。"""
    kind, heading, photo = code[:3]
    paper, accent, ink, header, header_height, side, split, edge, divider = palette
    paper_hex, ink_hex, accent_hex = color(paper), color(ink), color(contrast(accent, paper))
    root, rule = {}, {}

    def add(selector, **properties):
        """合并同一纸面选择器的声明，输出普通 CSS 文件。"""
        rule.setdefault(selector, {}).update({k.replace("_", "-"): v for k, v in properties.items()})

    root["color"] = ink_hex
    if kind in "lrd":
        root["padding"] = "0"
    if kind in "ha":
        if decoration:
            header_height = max(150, header_height)
        head = "var(--resume-color)" if not decoration and max(header) == min(header) and luma(header) > 180 else color(header)
        root["background-image"] = f"linear-gradient(to bottom, {head} {header_height}px, {paper_hex} {header_height}px)"
    elif kind in "lr" and sum(abs(a - b) for a, b in zip(side, paper)) >= 18:
        first, second = (color(side), paper_hex) if kind == "l" else (paper_hex, color(side))
        cut = "calc(100% * var(--resume-left-ratio))"
        root["background-image"] = f"linear-gradient(to right, {first} {cut}, {second} {cut})"
    if edge and kind in "sh":
        root["border-left"] = f"3px solid {color(edge)}"
    root.update(decoration_background(key, kind, photo, palette, decoration, root.get("background-image")))
    rule[".resume-paper"] = root
    size = 29 if kind in "lr" else 34
    align = "center" if kind in "tg" or photo == "c" else "left"
    add(".resume-paper h1", color=accent_hex, font_size=f"{size}px", text_align=align,
        font_weight="700", letter_spacing="2px" if kind in "htg" else "1px")
    add(".resume-paper h3", color=ink_hex, margin="7px 0 3px")
    add(".resume-paper p, .resume-paper li", margin_block="3px")
    add(".resume-paper h2", color=accent_hex, font_size="14px", font_weight="700",
        padding_bottom="4px", margin="19px 0 7px", border_bottom=f"1px solid {accent_hex}")
    if heading in "btp":
        tone = color(tuple(round(.19 * a + .81 * b) for a, b in zip(accent, paper)))
        if heading == "b":
            add(".resume-paper h2", background_color=tone, border_bottom="0", padding="4px 10px")
        else:
            stop = 141 if heading == "t" else 111
            add(".resume-paper h2", color="#ffffff",
                background_image=f"linear-gradient(to right, {accent_hex} {stop}px, {paper_hex} {stop}px)",
                border_radius="13px 0 0 13px" if heading == "p" else "0",
                padding="3px 10px", border_bottom=f"1px solid {tone}")
    elif heading == "i":
        add(".resume-paper h2 .resume-icon-inline", color=accent_hex, padding_right="4px")
    elif heading == "n":
        add(".resume-paper h2", border_bottom="0", letter_spacing="1px")
    selector = (".resume-paper > .resume-section:has(h1), "
                ".resume-paper [data-paper-header] .resume-section:has(h1)")
    if kind == "s" and divider:
        add(selector, border_bottom=f"2px solid {color(divider)}", padding_bottom="8px")
    if kind in "ha":
        if decoration:
            # 首段可能包住双栏，白色页眉字只应用到页首的直接子节点。
            direct_header = ".resume-paper .resume-section:has(h1) > :is(h1, p)"
            add(selector, padding_bottom="16px", margin_bottom=f"{max(17, header_height - 112)}px")
            add(direct_header, color="#ffffff" if luma(header) < 150 else color(ink),
                line_height="1.35", **({"padding_left": "112px"} if photo == "l" else {}))
        else:
            add(selector, padding_bottom="16px", margin_bottom=f"{max(17, header_height - 104)}px",
                **({"padding_left": "112px"} if photo == "l" else {}))
            add(".resume-paper .resume-section:has(h1) h1, .resume-paper .resume-section:has(h1) p",
                color="#ffffff" if luma(header) < 150 else color(ink))
    if decoration and kind == "s" and photo == "l":
        # 通栏页首的示例头像可自由调整，初始职位和联络资料整组避开头像。
        add(".resume-paper .resume-section:has(h1) > p", padding_left="120px")
    if decoration and key in ("1-128", "3-124"):
        # 上边的原始花叶有实心区域，给第一章保留与插画之间的净空。
        add(selector, padding_bottom="53px")
    if kind in "lrda":
        column = ".resume-paper .resume-two-column"
        lane = column + ' [data-column="%s"]'
        add(column, **{"--resume_column_gap": "0px"})
        add(lane % "left", padding="32px 24px 46px 38px")
        add(lane % "right", padding="32px 34px 46px 23px")
        sidebar = "left" if kind == "l" else "right"
        if kind != "d":
            line = "border_right" if kind == "l" else "border_left"
            add(lane % sidebar, **{line: f"1px solid {color(tuple(round(.35 * a + .65 * b) for a,b in zip(accent,paper)))}"})
            if kind != "a" and sum(abs(a - b) for a,b in zip(side,paper)) >= 18:
                tone = "#fbfcfd" if luma(side) < 136 else "#192229"
                add(lane % sidebar, color=tone)
                add((lane % sidebar) + " :is(h1, h2, h3, a)", color=tone, background_image="none")
        if kind != "a" and photo in "lr":
            side_photo = "left" if photo == "l" else "right"
            add(lane % side_photo, padding_top="159px")
        elif kind != "a" and photo == "c":
            add(".resume-paper > .resume-section:has(h1)", padding_top="142px")
            add(".resume-paper .resume-section:has(h1) p", text_align="center")
    if photo != "n" and kind not in "tg":
        add(".resume-paper .resume-photo-space", display="none")
        add(".resume-paper .resume-photo", border_radius="50%" if kind in "ld" or photo == "c" else "0")
        if kind not in "lrdatg":
            pad = "120px" if photo == "l" and kind != "h" else "14px" if photo == "r" else "0"
            if photo == "c":
                add(".resume-paper h1", margin_top="110px")
            else:
                add(".resume-paper h1", padding_left=pad)
    if kind in "tg":
        grid_color = color(tuple(round(.52 * a + .48 * b) for a,b in zip(ink, paper)))
        border = f"1px solid {grid_color}" if kind == "t" else "0"
        add(".resume-paper table", border=border, border_right="0", border_bottom="0",
            border_radius="0", font_size="11px", margin_top="12px")
        add(".resume-paper table tbody tr td, .resume-paper table tbody tr:nth-child(even) td",
            color=ink_hex, background_color=paper_hex, border="0", border_right=border, border_bottom=border,
            padding="8px 9px")
        if grid:
            spans = [row[0] for row in grid["rows"]]
            total = sum(spans)
            target = min(total, 785)
            cumulative_scale = target / total
            add(".resume-paper h1", margin_top=f"{clamp(grid['top'] - 105, 0, 74)}px")
            for y, (height, _) in enumerate(grid["rows"], 1):
                pad = clamp(round((height * cumulative_scale - 19) / 2), 1, 53)
                add(f".resume-paper table tbody tr:nth-child({y}) td", padding_block=f"{pad}px")
        if frame and not grid:
            margin = clamp(round(frame["top"] - 105), 0, 48)
            add(".resume-paper h1", margin_top=f"{margin}px")
            if kind == "t" and heading == "b":
                pad = clamp(round(frame["height"] / 56), 8, 16)
                add(".resume-paper table tbody td, .resume-paper table tbody tr:nth-child(even) td", padding=f"{pad}px 9px")
        if kind == "g":
            add(".resume-paper table tbody td, .resume-paper table tbody tr:nth-child(even) td", padding="7px 9px")
    lines = [f"/* 原图 {key}。独立纸面样式按参考图的布局、色块与网格边界制作。 */"]
    for selector, properties in rule.items():
        lines.append(selector + " {")
        lines.extend(f"  {k}: {v};" for k, v in properties.items())
        lines.append("}")
    return "\n".join(lines) + "\n"


def decoration_background(key, kind, photo, palette, decoration, tint):
    """将装饰与已有底色分层，尺寸与锚点使用对应背景层的顺序。"""
    if not decoration:
        return {}
    if uses_css_decoration(key, kind, decoration):
        layers = column_decoration_css(key, decoration, kind, photo, palette)
    else:
        layers = [(f'url("/templates/decorations/{key}.png")', "100% auto", "top center")]
    if tint:
        layers.append((tint, "100% 100%", "top center"))
    images, sizes, positions = zip(*layers)
    return {
        "background-image": ", ".join(images),
        "background-position": ", ".join(positions),
        "background-repeat": "no-repeat",
        "background-size": ", ".join(sizes),
    }


def main():
    """校验逐图筛选无遗漏，并按清单写出入库模板与未收录缘由。"""
    images = {}
    for path in (ROOT / "ResumeCollection-main").glob("*/*/*.jpg"):
        key = path.parent.parent.name[0] + "-" + path.parent.name
        if key in images:
            raise RuntimeError(f"来源编号重复：{key}")
        images[key] = path
    lines = [line.split("\t") for line in (CATALOG / "screening.tsv").read_text().splitlines()
             if line and not line.startswith("#")]
    if sorted(line[0] for line in lines) != sorted(images):
        raise RuntimeError("筛选清单与参考图编号不一致")
    motifs = {
        key: (design, motif)
        for key, design, motif in (
            row.split("\t") for row in (CATALOG / "decorations.tsv").read_text().splitlines()
            if row and not row.startswith("#")
        )
    }
    decisions = {key: code for key, code, *_ in lines}
    if any(decisions.get(key) != design for key, (design, _) in motifs.items()):
        raise RuntimeError("装饰清单中的版式与逐图筛选结果不一致")
    DECORATIONS.mkdir(parents=True, exist_ok=True)
    PAPER_STYLES.mkdir(parents=True, exist_ok=True)
    designs = []
    for key, code, *_ in lines:
        if len(code) == 1:
            continue
        _, decoration = motifs.get(key, (code, None))
        with Image.open(images[key]) as source:
            if not .64 < source.width / source.height < .82:
                raise RuntimeError(f"已收录版式需要 A4 纵向纸面：{key}")
            palette = appearance(source, code[0])
            if decoration and not uses_css_decoration(key, code[0], decoration):
                draw_decoration(key, decoration, code, source, palette, DECORATIONS / f"{key}.png")
            grid = (extract_grid(source) or extract_grid(source, 248, 5)) if code[0] == "t" else None
            frame = table_frame(source) if code[0] in "tg" else None
            if grid and code[1:3] == "fr":
                right = len(grid["columns"])
                has_portrait_cell = any(
                    left + colspan == right and rowspan >= 2
                    and sum(grid["columns"][left:right]) >= 67
                    for _, line in grid["rows"][:4]
                    for left, colspan, rowspan in line
                )
                if not has_portrait_cell:
                    grid = None
        paper, accent, _, _, _, _, split, _, _ = palette
        info = {
            "source": key,
            "design": code,
            "color": color(contrast(accent, paper)),
            "paper": color(paper),
            "split": split,
        }
        if decoration:
            info["decoration"] = decoration
        if grid:
            info["grid"] = grid
        if frame:
            info["tablePadding"] = clamp(frame["left"], 28, 70)
        designs.append(info)
        (PAPER_STYLES / f"image-{key}.css").write_text(format_css(key, code, palette, grid, frame, decoration))
    serialized = ",\n".join("  " + json.dumps(item, ensure_ascii=False, separators=(",", ":")) for item in designs)
    (CATALOG / "screened.json").write_text("[\n" + serialized + "\n]\n")
    print(f"已筛查 {len(images)} 张，新增 {len(designs)} 套，其中 {sum('grid' in d for d in designs)} 套提取到原图网格")


if __name__ == "__main__":
    main()
