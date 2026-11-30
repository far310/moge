"""绘制纸面装饰，并可从人工标记的无字区域保留插画素材。"""

from math import cos, pi, sin
from PIL import Image, ImageDraw, ImageFilter

WIDTH, HEIGHT, SCALE = 794, 1123, 2

# 这些方框经过逐图核对，保留独立插画，排除原图姓名、联络信息和履历文字。
ARTWORK = {
    "1-088": ((0, 675, 150, 1123), (249, 248, 227)),
    "1-128": ((582, 0, 794, 241), (250, 250, 250)),
    "1-168": ((35, 870, 202, 1109), (255, 255, 255)),
    "1-191": ((615, 860, 794, 1123), (240, 240, 240)),
    "3-004": ((611, 915, 794, 1123), (154, 193, 204)),
    "3-113": ((657, 899, 794, 1123), (255, 255, 255)),
    "3-124": ((523, 0, 794, 255), (255, 255, 255)),
}


def mix(a, b, amount):
    """色块与纸色混合，浅色装饰给正文补留对比度。"""
    return tuple(round(x * (1 - amount) + y * amount) for x, y in zip(a, b))


# 双栏的几何装饰属于纸面布局，独立插画和墨迹仍由素材绘制。
COLUMN_CSS_MOTIFS = {
    "bubble", "chevron", "corner", "diagonal", "diamond", "frame",
    "notch", "skills", "stripes", "tiles",
}


def column_decoration_css(key, motif, kind, photo, palette):
    """返回双栏几何装饰的渐变、尺寸和锚点，栏内图形随当前栏宽变化。"""
    paper, accent, ink, header, header_height, side, *_ = palette
    strong = accent if max(accent) - min(accent) > 22 else mix(ink, accent, .4)
    pale = mix(paper, strong, .25)
    light = mix(paper, strong, .12)
    contour = mix(paper, strong, .60)
    warm = mix(strong, (230, 159, 54), .74)
    left_width = "calc(100% * var(--resume-left-ratio))"
    side_width = left_width if kind == "l" else "calc(100% * (1 - var(--resume-left-ratio)))"
    layers = []

    def hex_color(rgb):
        """将取样颜色写成 CSS 色值，可带透明度。"""
        return "#" + "".join(f"{channel:02x}" for channel in rgb)

    def bar(rgb, size, position):
        """使用单色渐变绘制可独立定位的色块。"""
        fill = hex_color(rgb)
        layers.append((f"linear-gradient({fill}, {fill})", size, position))

    def triangle(rgb, direction, size, position):
        """用穿过背景区域对角线的硬色标绘制三角形。"""
        layers.append((f"linear-gradient(to {direction}, {hex_color(rgb)} 50%, transparent 50%)",
                       size, position))

    def dot(rgb, radius, position, center="center"):
        """以硬色标绘制圆形，侧栏圆形可被自身的背景区域裁切。"""
        fill = hex_color(rgb)
        layers.append((f"radial-gradient(circle at {center}, {fill} {radius}px, transparent {radius}px)",
                       f"{side_width} {radius * 2}px" if kind in "lr" else f"{radius * 2}px {radius * 2}px",
                       position))

    if motif == "diagonal":
        start = min(max(105, header_height), 232)
        if kind in "lr":
            x = "left" if kind == "l" else "right"
            fill = mix(side, strong, .54)
            triangle(fill, "bottom left", f"{side_width} 40px", f"{x} top {start + 38}px")
            bar(fill, f"{side_width} {start + 38}px", f"{x} top")
        elif kind == "a":
            angle = 25 + int(key[-3:]) % 38
            triangle(header, "bottom left", f"100% {angle}px", f"left top {max(150, start)}px")
            triangle(strong, "top left", "100% 46px", "left bottom 42px")
            bar(strong, "100% 42px", "left bottom")
        else:
            triangle(pale, "bottom right", "100% 106px", "left top 39px")
            bar(pale, "100% 39px", "left top")
            triangle(contour, "top left", "30% 107px", "right bottom")
    elif motif == "stripes":
        shades = [mix(strong, warm, i * .27) for i in range(4)]
        stops = ", ".join(f"{hex_color(shade)} {i * 25}% {(i + 1) * 25}%"
                          for i, shade in enumerate(shades))
        layers.append((f"linear-gradient(to right, {stops})", "100% 8px", "left top 5px"))
        if kind == "l":
            for i, shade in enumerate(shades[:3]):
                bar((*shade, 145), f"{left_width} 8px", f"left top {311 + i * 174}px")
    elif motif == "bubble":
        for offset, radius, fill in reversed(((0, 70, pale), (68, 47, light), (105, 22, warm))):
            x = 60 + offset if photo == "l" else 64 + offset
            position = f"{'left' if photo == 'l' else 'right'} {max(x - radius, 0)}px"
            center = "center"
            if kind in "lr":
                position = "left" if kind == "l" else "right"
                center = f"{min(85, 24 + offset / 2):g}%"
                center += " 50%"
            y = round((42 if kind == "a" else 980) + offset * .24 - radius)
            anchor = f"top {y}px" if kind == "a" else f"bottom {HEIGHT - y - radius * 2}px"
            dot(fill, radius, f"{position} {anchor}", center)
    elif motif == "chevron":
        width = f"min(192px, {side_width})" if kind in "lr" else "192px"
        x = "left" if kind == "l" else "right 13px"
        layers.append((
            f"conic-gradient(from 297deg at 50% 100%, {hex_color(pale)} 0deg 126deg, transparent 126deg)",
            f"{width} 49px", f"{x} top 125px",
        ))
        bar(pale, f"{width} 108px", f"{x} top 18px")
    elif motif in ("frame", "skills"):
        inset = 13 if motif == "frame" else 18
        if motif == "skills":
            for i in range(3):
                layers.append((f"radial-gradient(circle, transparent 5px, {hex_color(contour)} 5px 7px, transparent 7px)",
                               "14px 14px", f"right {42 + i * 27}px bottom 29px"))
        for y in ("top 14px", "bottom 23px"):
            bar(pale, f"calc(100% - {2 * inset}px) 2px", f"center {y}")
        for x in ("left", "right"):
            bar(pale, "2px calc(100% - 39px)", f"{x} {inset - 1}px top 15px")
    elif motif == "corner":
        triangle(strong, "bottom right", "128px 94px", "left top")
        triangle(contour, "top left", "72px 62px", "right bottom")
    elif motif == "notch":
        bar(strong, "100% 16px", "left top")
        bar(strong, "28% 16px", "center top 16px")
        bar(strong, "100% 5px", "left bottom 22px")
    elif motif == "tiles":
        for i in range(5):
            tint = mix(pale, warm, i / 6)
            angle = 153 if i % 2 == 0 else 62
            layers.append((f"linear-gradient({angle}deg, transparent 23%, {hex_color(tint)} 23% 77%, transparent 77%)",
                           "68px 45px", f"right {i * 28}px top {i % 2 * 21}px"))
        bar(strong, "100% 6px", "left top 5px")
    elif motif == "diamond":
        # 四块直角三角形以中间为实心角，节点和轴线按纸张高度分布。
        fill = hex_color(strong)
        for y in (16, 34, 53, 72, 90):
            for direction, x, offset in (("top right", 20, -8), ("top left", 12, -8),
                                         ("bottom right", 20, 0), ("bottom left", 12, 0)):
                layers.append((f"linear-gradient(to {direction}, {fill} 50%, transparent 50%)",
                               "8px 8px", f"left {x}px top calc({y}% + {offset + 4}px)"))
        bar(contour, "2px 74%", "left 19px top calc(100% * 16 / 26)")
    return layers


def scaled(points):
    """将 A4 纸面坐标转换成 2 倍输出图像的坐标。"""
    return [(round(x * SCALE), round(y * SCALE)) for x, y in points]


class Decoration:
    """统一绘制独立的透明装饰层，图层自带纸面坐标。"""

    def __init__(self):
        self.image = Image.new("RGBA", (WIDTH * SCALE, HEIGHT * SCALE))
        self.draw = ImageDraw.Draw(self.image)

    def polygon(self, points, fill):
        """绘制多边形色块。"""
        self.draw.polygon(scaled(points), fill=fill)

    def line(self, points, fill, width=1):
        """绘制基于纸面像素的线条与轮廓。"""
        self.draw.line(scaled(points), fill=fill, width=width * SCALE, joint="curve")

    def ellipse(self, x, y, rx, ry, fill, outline=None, width=1):
        """绘制节点、圆角色块和空心图标。"""
        self.draw.ellipse(
            scaled([(x - rx, y - ry), (x + rx, y + ry)]),
            fill=fill, outline=outline, width=width * SCALE,
        )

    def bezier(self, start, control1, control2, end, fill, width=1):
        """对三次贝塞尔分段取样，绘制原图中的弧形装饰。"""
        points = []
        for i in range(49):
            t = i / 48
            u = 1 - t
            points.append(tuple(u**3 * a + 3*u*u*t * b + 3*u*t*t * c + t**3 * d
                                for a,b,c,d in zip(start, control1, control2, end)))
        self.line(points, fill, width)

    def crop(self, source, box, paper):
        """提取已核对的插画区域，按纸底色去背景并柔化内侧裁切边缘。"""
        x0, y0, x1, y1 = box
        normalized = source.convert("RGB").resize(self.image.size, Image.Resampling.LANCZOS)
        art = normalized.crop((x0 * SCALE, y0 * SCALE, x1 * SCALE, y1 * SCALE))
        w, h = art.size
        alpha = []
        for i, rgb in enumerate(art.getdata()):
            x, y = i % w, i // w
            difference = max(abs(a - b) for a, b in zip(rgb, paper))
            fade = min(
                1,
                x / 18 if x0 else 1, (w - x - 1) / 18 if x1 < WIDTH else 1,
                y / 18 if y0 else 1, (h - y - 1) / 18 if y1 < HEIGHT else 1,
            )
            alpha.append(round(255 * min(1, max(0, (difference - 9) / 29)) * fade))
        mask = Image.new("L", (w, h))
        mask.putdata(alpha)
        art.putalpha(mask)
        self.image.alpha_composite(art, dest=(x0 * SCALE, y0 * SCALE))


def botanical(layer, accent, pale, mirrored, tint):
    """在纸面外缘绘制枝叶，保留中间版心。"""
    edge = WIDTH if mirrored else 0
    sign = -1 if mirrored else 1
    for branch, depth in enumerate((98, 152, 196)):
        y = 50 + branch * 31 if mirrored else 1052 - branch * 17
        direction = 1 if mirrored else -1
        start = (edge, y)
        end = (edge + sign * depth, y + direction * (64 + branch * 17))
        layer.bezier(start, (edge + sign * 47, y), (edge + sign * 72, end[1]), end, pale, 3)
        for i in range(1, 7):
            x = edge + sign * depth * i / 7
            leaf_y = y + (end[1] - y) * i / 7
            side = (-1 if i % 2 else 1) * direction
            gold = mix(accent, tint, .42 + i * .06)
            layer.ellipse(x, leaf_y + 12 * side, 8 + i, 5 + i / 2, gold)


def layout_decoration(layer, motif, kind, photo, palette, variation):
    """按参考图的几何形态绘制路径、划分线、角标或装饰色块。"""
    paper, accent, ink, header, header_height, side, split, *_ = palette
    strong = accent if max(accent) - min(accent) > 22 else mix(ink, accent, .4)
    pale = mix(paper, strong, .25)
    light = mix(paper, strong, .12)
    contour = mix(paper, strong, .60)
    warm = mix(strong, (230, 159, 54), .74)
    bottom = HEIGHT - 24
    edge = round(WIDTH * split / 100)
    start = min(max(105, header_height), 232)
    if motif == "diagonal":
        if kind in "ha":
            height = max(150, start)
            angle = 25 + variation % 38
            layer.polygon([(0, 0), (WIDTH, 0), (WIDTH, height + angle), (0, height + 1)], header)
            layer.polygon([(0, bottom - 64), (WIDTH, bottom - 18), (WIDTH, HEIGHT), (0, HEIGHT)], strong)
        elif kind in "lr":
            left = 0 if kind == "l" else edge
            right = edge if kind == "l" else WIDTH
            layer.polygon([(left, 0), (right, 0), (right, start + 78), (left, start + 38)], mix(side, strong, .54))
            layer.line([(left, start + 38), (right, start + 78)], pale, 3)
        else:
            layer.polygon([(0, 0), (WIDTH, 0), (WIDTH, 39), (0, 145)], pale)
            layer.polygon([(WIDTH - 238, HEIGHT), (WIDTH, HEIGHT - 107), (WIDTH, HEIGHT)], contour)
    elif motif in ("chevron", "ribbon", "corner", "notch"):
        if motif == "chevron":
            anchor = (edge / 2) if kind == "l" else WIDTH - 109
            layer.polygon([(anchor - 96, 18), (anchor + 96, 18), (anchor + 96, 126),
                           (anchor, 175), (anchor - 96, 126)], pale)
            layer.line([(anchor - 87, 140), (anchor, 185), (anchor + 87, 140)], contour, 2)
        elif motif == "ribbon":
            left = 23 if photo == "r" else WIDTH - 252
            layer.polygon([(left, 0), (left+228, 0), (left+205, 35), (left+24, 35)], strong)
            layer.polygon([(left + 32, 41), (left+194, 41), (left+184, 46), (left+44, 46)], pale)
        elif motif == "corner":
            layer.polygon([(0, 0), (128, 0), (0, 94)], strong)
            layer.polygon([(WIDTH, HEIGHT), (WIDTH - 72, HEIGHT), (WIDTH, HEIGHT - 62)], contour)
        else:
            layer.polygon([(0, 0), (WIDTH, 0), (WIDTH, 16), (521, 16), (504, 32), (280, 32), (267, 16), (0, 16)], strong)
            layer.line([(0, bottom), (WIDTH, bottom)], strong, 5)
    elif motif in ("bubble", "wave", "balloon"):
        if motif == "bubble":
            x0 = 60 if photo == "l" else WIDTH - 64
            y0 = 42 if kind in "hs" else 980
            for offset, radius, shade in ((0, 70, pale), (68, 47, light), (105, 22, warm)):
                x = x0 + offset if photo == "l" else x0 - offset
                layer.ellipse(x, y0 + offset * .24, radius, radius, shade)
        elif motif == "wave":
            layer.bezier((0, 59), (204, -18), (548, 95), (WIDTH, 22), contour, 9)
            layer.bezier((0, HEIGHT - 12), (172, HEIGHT - 119), (652, HEIGHT + 22), (WIDTH, HEIGHT - 39), pale, 13)
        else:
            for i in range(7):
                x = 650 + i * 21
                y = bottom - 101 - (i % 3) * 31
                shade = mix(strong, warm, i / 8)
                layer.bezier((746, HEIGHT), (746, bottom - 46), (x, y + 61), (x,y), shade, 1)
                layer.ellipse(x, y, 13, 13, shade)
    elif motif in ("timeline", "diamond"):
        x = 20 if kind != "l" else edge + 14
        top = max(start + 66, 183)
        end = bottom - 90
        layer.line([(x, top), (x, end)], contour, 2)
        for index in range(5):
            y = round(top + (end - top) * index / 4)
            if motif == "diamond":
                layer.line([(x, y - 8), (x + 8, y), (x, y + 8), (x - 8, y), (x, y - 8)], strong, 2)
            else:
                radius = 8 if index % 2 == 0 else 5
                layer.ellipse(x, y, radius, radius, paper, strong, 2)
    elif motif in ("tiles", "triangles", "stripes"):
        if motif == "tiles":
            for index in range(5):
                x = WIDTH - 19 - index * 28
                y = 20 + (index % 2) * 21
                shade = mix(pale, warm, index / 6)
                layer.polygon([(x-49,y),(x,y-29),(x+26,y+4),(x-21,y+37)], shade)
            layer.line([(0, 8), (WIDTH, 8)], strong, 6)
        elif motif == "triangles":
            for i in range(4):
                x = WIDTH - 147 + i * 34
                layer.polygon([(x - 21, bottom), (x, bottom - 26 - (i%3)*11), (x + 22, bottom)],
                              mix(contour, strong, i / 4))
        else:
            for i in range(4):
                x = i * (WIDTH / 4)
                shade = mix(strong, warm, i * .27)
                layer.line([(x, 9), (x + WIDTH / 4, 9)], shade, 8)
                if kind == "l" and i < 3:
                    y = 315 + i * 174
                    layer.line([(0, y), (edge, y)], (*shade, 145), 8)
    elif motif in ("frame", "skills"):
        inset = 13 if motif == "frame" else 18
        layer.line([(inset, 15), (WIDTH-inset,15), (WIDTH-inset,bottom),
                    (inset,bottom), (inset,15)], pale, 2)
        if motif == "skills":
            for i in range(3):
                layer.ellipse(WIDTH - 49 - i * 27, bottom - 12, 7, 7, None, contour, 2)
    elif motif in ("ink", "watercolor", "night"):
        haze = Image.new("RGBA", layer.image.size)
        draw = ImageDraw.Draw(haze)
        for index in range(9):
            angle = index * 2 * pi / 9
            x = WIDTH - 125 + cos(angle) * (71 + variation % 20)
            y = 23 + sin(angle) * 53
            radius = 26 + index * 4
            tint = mix(pale, ink if motif in ("ink","night") else warm, index * .025)
            draw.ellipse(scaled([(x-radius,y-radius),(x+radius,y+radius)]), fill=(*tint, 60 if motif != "night" else 93))
        layer.image.alpha_composite(haze.filter(ImageFilter.GaussianBlur(17)))
    elif motif == "crosses":
        # 续页原图右下的医疗符号移到空白页脚，保留可写正文的版心。
        for x, y, size in ((748, 1035, 23), (700, 1084, 12), (765, 1090, 9)):
            layer.line([(x-size,y), (x+size,y)], warm, max(4, size // 2))
            layer.line([(x,y-size), (x,y+size)], warm, max(4, size // 2))
    elif motif == "botanical":
        botanical(layer, strong, contour, photo != "r", paper)
    else:
        raise ValueError(f"未知装饰形态：{motif}")


def draw_decoration(key, motif, code, source, palette, destination):
    """以独立资产保存纸面装饰，正文与示例头像由平台单独渲染。"""
    layer = Decoration()
    if key in ARTWORK:
        layer.crop(source, *ARTWORK[key])
    else:
        layout_decoration(layer, motif, code[0], code[2], palette, int(key[-3:]))
    layer.image.save(destination, optimize=True)
