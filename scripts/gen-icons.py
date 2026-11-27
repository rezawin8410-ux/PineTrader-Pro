#!/usr/bin/env python3
"""Generate PWA icons for PineTrader Pro — candlestick chart logo on dark bg."""
from PIL import Image, ImageDraw

ACCENT = (41, 98, 255)      # #2962FF
GREEN = (38, 166, 154)      # #26A69A
RED = (242, 54, 69)         # #F23645
BG = (19, 23, 34)           # #131722


def draw_logo(size: int, maskable: bool = False) -> Image.Image:
    img = Image.new('RGB', (size, size), BG)
    d = ImageDraw.Draw(img)
    s = size

    # scale factor: maskable needs safe zone (logo within inner 66%)
    pad = 0.28 * s if maskable else 0.16 * s
    area = s - 2 * pad

    # subtle grid
    grid_c = (30, 34, 45)
    for i in range(1, 5):
        y = pad + area * i / 5
        d.line([(pad, y), (s - pad, y)], fill=grid_c, width=max(1, s // 256))

    # trend line
    line_c = ACCENT
    w = max(2, int(s * 0.022))
    pts = [
        (pad + area * 0.05, pad + area * 0.78),
        (pad + area * 0.30, pad + area * 0.52),
        (pad + area * 0.55, pad + area * 0.64),
        (pad + area * 0.95, pad + area * 0.14),
    ]
    d.line(pts, fill=line_c, width=w, joint='curve')

    # candlesticks
    cw = area * 0.10
    candles = [
        (0.18, 0.34, 0.62, RED),
        (0.42, 0.24, 0.58, GREEN),
        (0.66, 0.12, 0.52, GREEN),
    ]
    for cx, top, bottom, color in candles:
        x = pad + area * cx
        y1 = pad + area * top
        y2 = pad + area * bottom
        # wick
        d.line([(x + cw / 2, y1 - area * 0.05), (x + cw / 2, y2 + area * 0.05)], fill=color, width=max(1, int(cw * 0.18)))
        # body
        d.rounded_rectangle(
            [x, y1, x + cw, y2],
            radius=cw * 0.22,
            fill=color,
        )

    # arrow head on trendline end
    ax, ay = pts[-1]
    ah = area * 0.09
    d.polygon([(ax + ah, ay - ah), (ax - ah * 0.6, ay - ah), (ax - ah * 0.2, ay + ah * 0.4)], fill=ACCENT)

    return img


for size in (192, 512):
    draw_logo(size, maskable=False).save(f'/home/z/my-project/public/icons/icon-{size}.png')
    draw_logo(size, maskable=True).save(f'/home/z/my-project/public/icons/icon-maskable-{size}.png')

# favicon
draw_logo(64).save('/home/z/my-project/public/icons/icon-64.png')
print('icons generated')
