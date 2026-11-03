# Draws the Discord card icons into assets/icons.
# Needs Pillow and the Inter font: python scripts/make_icons.py [path/to/Inter-ExtraBold.otf]
import re
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "icons"
FONT = sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf"
SIZE = 512
BG = (22, 24, 30)
VEIL = (139, 92, 246)


def font(px):
    return ImageFont.truetype(FONT, px)


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def base(accent=None):
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, SIZE - 1, SIZE - 1), radius=112, fill=BG)
    if accent:
        # soft glow in the corner plus a bar along the bottom
        glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
        ImageDraw.Draw(glow).ellipse((220, 220, 720, 720), fill=accent + (90,))
        glow = glow.filter(ImageFilter.GaussianBlur(70))
        mask = Image.new("L", (SIZE, SIZE), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, SIZE - 1, SIZE - 1), radius=112, fill=255)
        img.paste(glow, (0, 0), Image.composite(glow, Image.new("RGBA", glow.size), mask))
        d = ImageDraw.Draw(img)
        d.rounded_rectangle((96, 420, 416, 444), radius=12, fill=accent)
    return img


def label(img, text, color=(240, 240, 245)):
    d = ImageDraw.Draw(img)
    px = 230
    while True:
        f = font(px)
        box = d.textbbox((0, 0), text, font=f)
        if box[2] - box[0] <= 380 or px < 60:
            break
        px -= 10
    w, h = box[2] - box[0], box[3] - box[1]
    d.text(((SIZE - w) / 2 - box[0], (SIZE - h) / 2 - box[1] - 20), text, font=f, fill=color)
    return img


def veil(img):
    # translucent sweep over the lower half, the Codeveil mark
    layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.pieslice((-260, 300, 772, 960), 180, 360, fill=VEIL + (135,))
    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, SIZE - 1, SIZE - 1), radius=112, fill=255)
    img.alpha_composite(Image.composite(layer, Image.new("RGBA", layer.size), mask))
    return img


def logo():
    img = base()
    label(img, "</>", (236, 236, 245))
    return veil(img)


def langs():
    src = (ROOT / "src" / "languages.ts").read_text()
    rx = re.compile(r'icon: "([^"]+)".*?color: "(#[0-9a-f]{6})", short: "([^"]+)"')
    seen = {}
    for icon, color, short in rx.findall(src):
        seen.setdefault(icon, (color, short))
    return seen


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for icon, (color, short) in langs().items():
        label(base(hex_rgb(color)), short).save(OUT / f"{icon}.png")
    label(base((138, 138, 138)), "</>").save(OUT / "file.png")
    logo().save(OUT / "codeveil.png")
    label(base((0, 122, 204)), "IDE").save(OUT / "editor.png")
    label(base((229, 83, 75)), "DBG").save(OUT / "debug.png")
    label(base((245, 166, 35)), "Zz").save(OUT / "idle.png")
    logo().resize((256, 256), Image.LANCZOS).save(ROOT / "assets" / "logo.png")
    print(f"wrote {len(list(OUT.glob('*.png')))} icons")


if __name__ == "__main__":
    main()
