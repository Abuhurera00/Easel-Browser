"""Draw the Easel app icon (build/icon.png and build/icon.ico).

Run: python scripts/make-icon.py  (needs Pillow). The icon is original artwork:
three tiles on a warm canvas, joined by a link trail.
"""

from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 1024
SCALE = 4  # draw large, then downsample for smooth edges
PAPER = (244, 241, 234)
INK = (31, 29, 26)
ACCENT = (47, 111, 222)
TILE = (255, 255, 255)
BORDER = (217, 211, 197)
BAR = (247, 245, 240)


def s(value: float) -> int:
    return round(value * SCALE)


def tile(draw: ImageDraw.ImageDraw, x: float, y: float, w: float, h: float, accent: bool) -> None:
    # Soft shadow
    draw.rounded_rectangle(
        (s(x + 10), s(y + 18), s(x + w + 10), s(y + h + 18)), radius=s(40), fill=(0, 0, 0, 40)
    )
    draw.rounded_rectangle(
        (s(x), s(y), s(x + w), s(y + h)),
        radius=s(40),
        fill=TILE,
        outline=ACCENT if accent else BORDER,
        width=s(12 if accent else 8),
    )
    # Tile bar with a dot
    draw.rounded_rectangle((s(x + 30), s(y + 28), s(x + w - 30), s(y + 70)), radius=s(21), fill=BAR)
    draw.ellipse((s(x + 42), s(y + 38), s(x + 64), s(y + 60)), fill=ACCENT if accent else BORDER)
    # Content lines
    for i, frac in enumerate((0.75, 0.55, 0.65)):
        top = y + 104 + i * 44
        if top + 20 > y + h - 24:
            break
        draw.rounded_rectangle(
            (s(x + 36), s(top), s(x + 36 + (w - 72) * frac), s(top + 20)),
            radius=s(10),
            fill=(229, 225, 215),
        )


def main() -> None:
    out = Path(__file__).resolve().parent.parent / "build"
    out.mkdir(exist_ok=True)
    big = Image.new("RGBA", (s(SIZE), s(SIZE)), (0, 0, 0, 0))
    draw = ImageDraw.Draw(big, "RGBA")

    # Canvas background: rounded square with a dot grid
    draw.rounded_rectangle((s(40), s(40), s(984), s(984)), radius=s(210), fill=PAPER)
    for gx in range(140, 900, 64):
        for gy in range(140, 900, 64):
            draw.ellipse((s(gx - 5), s(gy - 5), s(gx + 5), s(gy + 5)), fill=(207, 200, 184))

    tile(draw, 150, 230, 420, 380, accent=True)
    tile(draw, 640, 190, 230, 200, accent=False)
    tile(draw, 640, 560, 250, 270, accent=False)

    # Link trail from the big tile's right edge to the lower tile's left edge (cubic curve)
    p0, p1, p2, p3 = (570, 470), (625, 470), (585, 700), (640, 700)
    points = []
    for i in range(101):
        t = i / 100
        x = (1 - t) ** 3 * p0[0] + 3 * (1 - t) ** 2 * t * p1[0] + 3 * (1 - t) * t**2 * p2[0] + t**3 * p3[0]
        y = (1 - t) ** 3 * p0[1] + 3 * (1 - t) ** 2 * t * p1[1] + 3 * (1 - t) * t**2 * p2[1] + t**3 * p3[1]
        points.append((s(x), s(y)))
    draw.line(points, fill=ACCENT, width=s(16), joint="curve")
    for cx, cy in (p0, p3):
        draw.ellipse((s(cx - 20), s(cy - 20), s(cx + 20), s(cy + 20)), fill=ACCENT)

    icon = big.resize((SIZE, SIZE), Image.LANCZOS)
    icon.save(out / "icon.png")
    icon.save(out / "icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print("wrote", out / "icon.png", out / "icon.ico")


if __name__ == "__main__":
    main()
