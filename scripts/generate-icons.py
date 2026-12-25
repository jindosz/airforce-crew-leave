import os
from PIL import Image, ImageDraw

OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "icons")
os.makedirs(OUT_DIR, exist_ok=True)


def render_icon(size: int, maskable: bool = False) -> Image.Image:
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (37, 99, 235, 255))
    draw = ImageDraw.Draw(img)

    if not maskable:
        bg = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        bdraw = ImageDraw.Draw(bg)
        bdraw.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=(37, 99, 235, 255))
        img = bg
        draw = ImageDraw.Draw(img)

    pad = int(s * (0.20 if maskable else 0.14))
    cal_x0, cal_x1 = pad, s - pad
    cal_y0, cal_y1 = int(s * (0.26 if maskable else 0.24)), s - pad
    cal_r = int(s * 0.07)

    # Calendar body
    draw.rounded_rectangle([cal_x0, cal_y0, cal_x1, cal_y1], radius=cal_r, fill=(255, 255, 255, 255))

    # Header bar
    hdr_h = int((cal_y1 - cal_y0) * 0.27)
    draw.rounded_rectangle([cal_x0, cal_y0, cal_x1, cal_y0 + hdr_h], radius=cal_r, fill=(29, 78, 216, 255))
    draw.rectangle([cal_x0, cal_y0 + hdr_h // 2, cal_x1, cal_y0 + hdr_h], fill=(29, 78, 216, 255))

    # Binder rings
    ring_w = int(s * 0.055)
    ring_h = int(s * 0.13)
    ring_y0 = cal_y0 - int(s * 0.075)
    for rx_frac in (0.34, 0.66):
        cx = int(s * rx_frac)
        draw.rounded_rectangle(
            [cx - ring_w // 2, ring_y0, cx + ring_w // 2, ring_y0 + ring_h],
            radius=ring_w // 2,
            fill=(219, 234, 254, 255),
        )

    # Stylized Air Force wings
    cx = s / 2
    wy = cal_y0 + hdr_h + (cal_y1 - (cal_y0 + hdr_h)) * 0.44
    span = (cal_x1 - cal_x0) * 0.38
    wing_pts = [
        (cx - span, wy + s * 0.01),
        (cx - span * 0.22, wy - s * 0.045),
        (cx, wy - s * 0.10),
        (cx + span * 0.22, wy - s * 0.045),
        (cx + span, wy + s * 0.01),
        (cx + span * 0.72, wy + s * 0.055),
        (cx + span * 0.18, wy + s * 0.025),
        (cx, wy + s * 0.085),
        (cx - span * 0.18, wy + s * 0.025),
        (cx - span * 0.72, wy + s * 0.055),
    ]
    draw.polygon(wing_pts, fill=(37, 99, 235, 255))

    # Category color dots (performance, crew consolation, mileage reward)
    dot_y = cal_y1 - int((cal_y1 - cal_y0) * 0.16)
    dot_r = int(s * 0.028)
    for dx_frac, color in (
        (0.35, (185, 105, 199, 255)),
        (0.50, (77, 181, 172, 255)),
        (0.65, (226, 114, 116, 255)),
    ):
        dx = int(s * dx_frac)
        draw.ellipse([dx - dot_r, dot_y - dot_r, dx + dot_r, dot_y + dot_r], fill=color)

    return img.resize((size, size), Image.Resampling.LANCZOS)


render_icon(192, False).save(os.path.join(OUT_DIR, "icon-192.png"))
render_icon(512, False).save(os.path.join(OUT_DIR, "icon-512.png"))
render_icon(512, True).save(os.path.join(OUT_DIR, "icon-maskable-512.png"))
render_icon(180, True).convert("RGB").save(os.path.join(OUT_DIR, "apple-touch-icon.png"))
print("Generated icons in", OUT_DIR)
