#!/usr/bin/env python3
"""Generate the hey-hi-hello awareness asset pack (A01-A15).

Square (1080x1080), portrait (1080x1350) and story (1080x1920) assets built
from the awareness campaign copy in ~/Downloads/awareness.md. Stills are
rendered with Pillow, diagrams as hand-authored SVG, motion clips frame-by-frame
to MP4 + GIF with ffmpeg.

Requires: Python 3.10+, Pillow, ffmpeg on PATH.
Usage:  python3 generate_awareness_assets.py            # everything
        python3 generate_awareness_assets.py A01 A09    # selected assets
"""

from __future__ import annotations

import base64
import io
import math
import shutil
import subprocess
import sys
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = HERE / "awareness-2026-12"
LOGO_PATH = ROOT / ".github" / "assets" / "logo.png"
FRAMES = Path("/tmp/opencode/awareness-frames")

SQ = (1080, 1080)
PORTRAIT = (1080, 1350)
STORY = (1080, 1920)
MARGIN = 72

# ---------------------------------------------------------------- palette
BG = (9, 12, 17)
PANEL = (17, 22, 29)
PANEL2 = (22, 28, 36)
TERM = (8, 11, 15)
BORDER = (38, 45, 55)
TEXT = (230, 237, 243)
DIM = (139, 148, 158)
MUTED = (88, 98, 111)
TEAL = (45, 212, 191)
TEAL_DARK = (15, 35, 34)
TEAL_LINE = (32, 74, 70)
GREEN = (63, 185, 80)
BLUE = (88, 166, 255)
AMBER = (240, 180, 41)
RED = (248, 81, 73)
PINK = (255, 122, 144)
WHITE = (255, 255, 255)

# ---------------------------------------------------------------- fonts
F_BOLD = "/usr/share/fonts/noto/NotoSans-Bold.ttf"
F_MED = "/usr/share/fonts/noto/NotoSans-Medium.ttf"
F_REG = "/usr/share/fonts/noto/NotoSans-Regular.ttf"
F_MONO = "/usr/share/fonts/TTF/Hack-Regular.ttf"
F_MONOB = "/usr/share/fonts/TTF/Hack-Bold.ttf"

for _p in (F_BOLD, F_MED, F_REG, F_MONO, F_MONOB):
    if not Path(_p).exists():
        raise SystemExit(f"missing font: {_p}")


@lru_cache(maxsize=512)
def F(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size)


# ---------------------------------------------------------------- basics
def bg(w: int, h: int) -> Image.Image:
    """Cached dark canvas with dot grid and two soft glows."""
    return _bg(w, h).copy()


@lru_cache(maxsize=8)
def _bg(w: int, h: int) -> Image.Image:
    img = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(img)
    for yy in range(20, h, 40):
        for xx in range(20, w, 40):
            d.ellipse([xx, yy, xx + 2, yy + 2], fill=(21, 27, 35))

    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([w * 0.55, -h * 0.18, w * 1.25, h * 0.38], fill=TEAL + (26,))
    gd.ellipse([-w * 0.35, h * 0.58, w * 0.45, h * 1.18], fill=BLUE + (20,))
    glow = glow.filter(ImageFilter.GaussianBlur(130))
    img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")
    return img


def frame(d: ImageDraw.ImageDraw, w: int, h: int) -> None:
    d.rounded_rectangle([18, 18, w - 18, h - 18], radius=26, outline=(27, 33, 42), width=2)


def panel(d, box, radius=22, fill=PANEL, outline=BORDER, width=2):
    d.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def tracked_width(d, text, font, tracking=2.0):
    return sum(d.textlength(c, font=font) for c in text) + tracking * max(0, len(text) - 1)


def tracked(d, xy, text, font, fill, tracking=2.0):
    x, y = xy
    for c in text:
        d.text((x, y), c, font=font, fill=fill)
        x += d.textlength(c, font=font) + tracking


def kicker(d, x, y, text, color=TEAL, size=19):
    tracked(d, (x, y), text.upper(), F(F_MONOB, size), color, tracking=2.6)


def fit_size(d, text, path, size, maxw, min_size=18):
    s = size
    while s > min_size and d.textlength(text, font=F(path, s)) > maxw:
        s -= 2
    return s


def headline(d, x, y, lines, size, maxw, leading=None, path=F_BOLD):
    """lines: [(text, color), ...] -- one shared size, shrunk to fit."""
    size = min(fit_size(d, t, path, size, maxw) for t, _ in lines)
    leading = leading or int(size * 1.14)
    for i, (t, col) in enumerate(lines):
        d.text((x, y + i * leading), t, font=F(path, size), fill=col)
    return y + len(lines) * leading


def wrap(d, text, font, maxw):
    words = text.split()
    lines, cur = [], ""
    for word in words:
        trial = (cur + " " + word).strip()
        if d.textlength(trial, font=font) <= maxw or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def paragraph(d, x, y, text, size, maxw, fill=DIM, leading=1.45, path=F_REG):
    font = F(path, size)
    lines = wrap(d, text, font, maxw)
    for i, line in enumerate(lines):
        d.text((x, y + i * int(size * leading)), line, font=font, fill=fill)
    return y + len(lines) * int(size * leading)


def pill(d, x, y, label, font, fg, fill, outline=None, padx=16, pady=8, radius=None):
    tw = d.textlength(label, font=font)
    h = font.size + pady * 2
    w = tw + padx * 2
    r = radius if radius is not None else h // 2
    d.rounded_rectangle([x, y, x + w, y + h], radius=r, fill=fill,
                        outline=outline, width=1 if outline else 0)
    d.text((x + padx, y + h / 2), label, font=font, fill=fg, anchor="lm")
    return w


@lru_cache(maxsize=1)
def logo_rgb() -> Image.Image:
    """Logo cropped to its artwork and flattened onto white."""
    im = Image.open(LOGO_PATH).convert("RGBA")
    bbox = im.getchannel("A").getbbox()
    if bbox:
        pad = 14
        bbox = (max(0, bbox[0] - pad), max(0, bbox[1] - pad),
                min(im.width, bbox[2] + pad), min(im.height, bbox[3] + pad))
        im = im.crop(bbox)
    white = Image.new("RGBA", im.size, (255, 255, 255, 255))
    return Image.alpha_composite(white, im).convert("RGB")


def logo_tile(img: Image.Image, x: int, y: int, size: int):
    tile = Image.new("RGB", (size, size), WHITE)
    logo = logo_rgb()
    inset = max(6, size // 10)
    box = size - inset * 2
    scale = min(box / logo.width, box / logo.height)
    nw, nh = max(1, int(logo.width * scale)), max(1, int(logo.height * scale))
    tile.paste(logo.resize((nw, nh), Image.LANCZOS), ((size - nw) // 2, (size - nh) // 2))
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=size // 4, fill=255)
    img.paste(tile, (x, y), mask)
    ImageDraw.Draw(img).rounded_rectangle([x, y, x + size, y + size], radius=size // 4,
                                          outline=(42, 50, 60), width=2)


def header(img, d, w, label="MIT · LOCAL-FIRST"):
    logo_tile(img, MARGIN, 64, 84)
    d.text((MARGIN + 104, 70), "hey-hi-hello", font=F(F_BOLD, 34), fill=TEXT)
    d.text((MARGIN + 105, 114), "local-first skill router", font=F(F_REG, 18), fill=DIM)
    font = F(F_MONOB, 15)
    tw = d.textlength(label, font=font)
    pill(d, w - MARGIN - tw - 32, 84, label, font, TEAL, TEAL_DARK, TEAL_LINE, padx=16, pady=9)


def footer(d, w, h, left="github.com/zvirox/hey-hi-hello",
           right="zvirox.in/skills/hey-hi-hello"):
    y = h - 72
    d.line([(MARGIN, y - 28), (w - MARGIN, y - 28)], fill=(28, 34, 43), width=1)
    d.ellipse([MARGIN, y + 2, MARGIN + 8, y + 10], fill=TEAL)
    d.text((MARGIN + 18, y - 4), left, font=F(F_MONO, 17), fill=DIM)
    d.text((w - MARGIN, y - 4), right, font=F(F_MONO, 17), fill=MUTED, anchor="ra")


def terminal(d, box, lines, fs=22, title="bash — hey-hi-hello", check_rows=()):
    x0, y0, x1, y1 = box
    d.rounded_rectangle(box, radius=18, fill=TERM, outline=BORDER, width=2)
    d.line([(x0, y0 + 46), (x1, y0 + 46)], fill=BORDER, width=2)
    for i, c in enumerate([RED, AMBER, GREEN]):
        cx = x0 + 26 + i * 24
        d.ellipse([cx, y0 + 16, cx + 13, y0 + 29], fill=c)
    d.text(((x0 + x1) / 2, y0 + 11), title, font=F(F_MONO, 15), fill=MUTED, anchor="ma")
    yy = y0 + 68
    lh = int(fs * 1.55)
    for row, segs in enumerate(lines):
        if not segs:
            yy += int(lh * 0.55)
            continue
        if row in check_rows:
            check(d, x0 + 37, yy + fs * 0.55, 7, GREEN, 2)
        xx = x0 + 26
        for text, col in segs:
            d.text((xx, yy), text, font=F(F_MONO, fs), fill=col)
            xx += d.textlength(text, font=F(F_MONO, fs))
        yy += lh
    return yy


def code_panel(d, box, code, fs=26, label=None, accent=TEAL):
    x0, y0, x1, y1 = box
    d.rounded_rectangle(box, radius=16, fill=TERM, outline=BORDER, width=2)
    d.rounded_rectangle([x0, y0 + 14, x0 + 5, y1 - 14], radius=3, fill=accent)
    cy = (y0 + y1) / 2
    d.text((x0 + 26, cy), "$", font=F(F_MONOB, fs), fill=accent, anchor="lm")
    d.text((x0 + 26 + d.textlength("$ ", font=F(F_MONO, fs)), cy), code,
           font=F(F_MONO, fs), fill=TEXT, anchor="lm")
    if label:
        d.text((x1 - 20, cy), label, font=F(F_MONO, 15), fill=MUTED, anchor="rm")


def arrow(d, x1, y1, x2, y2, color=BORDER, width=2, head=8):
    d.line([(x1, y1), (x2, y2)], fill=color, width=width)
    ang = math.atan2(y2 - y1, x2 - x1)
    for s in (-1, 1):
        d.line([(x2, y2), (x2 - head * math.cos(ang + s * 0.5),
                          y2 - head * math.sin(ang + s * 0.5))], fill=color, width=width)


def check(d, cx, cy, r, color=GREEN, width=3):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=color, width=width)
    d.line([(cx - r * 0.45, cy + r * 0.02), (cx - r * 0.1, cy + r * 0.38),
            (cx + r * 0.5, cy - r * 0.38)], fill=color, width=width, joint="curve")


def save(img, name):
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / name
    img.save(path)
    print(f"  {name}  ({path.stat().st_size // 1024} KB)")


# ---------------------------------------------------------------- A01
def a01():
    w, h = SQ
    img = bg(w, h)
    d = ImageDraw.Draw(img)
    frame(d, w, h)
    header(img, d, w)

    kicker(d, MARGIN, 204, "SKILL ROUTING, FIXED")
    headline(d, MARGIN, 242, [("442 skills installed.", TEXT), ("3 that matter.", TEAL)], 76, 936)
    paragraph(d, MARGIN, 450,
              "Your agent reads every installed SKILL.md on every turn. "
              "hey-hi-hello hands it only the few that fit.",
              28, 900)

    terminal(d, (MARGIN, 566, w - MARGIN, 884), [
        [("$ ", TEAL), ('npx hey-hi-hello rank "make this table accessible on mobile"', TEXT)],
        [],
        [("  accessibility-audit   ", TEXT), ("matched: accessible", MUTED)],
        [("  mobile-android        ", TEXT), ("matched: mobile", MUTED)],
        [("  mobile-ios            ", TEXT), ("matched: mobile", MUTED)],
        [],
        [("3 selected", GREEN), ("  ·  442 indexed  ·  offline", DIM)],
        [("→ ", TEAL), ("handed to your agent as SKILL.md paths", DIM)],
    ], fs=21, check_rows={2, 3, 4})
    footer(d, w, h)
    save(img, "A01-square-hero-442-skills.png")


# ---------------------------------------------------------------- A02
def a02():
    w, h = STORY
    img = bg(w, h)
    d = ImageDraw.Draw(img)
    frame(d, w, h)
    header(img, d, w, "MEASURED · NOT HYPE")

    kicker(d, MARGIN, 250, "THE PER-TURN TOKEN TAX")
    headline(d, MARGIN, 296, [("442 skills.", TEXT), ("28,567 tokens.", AMBER), ("Every turn.", TEXT)],
             92, 936, leading=104)
    paragraph(d, MARGIN, 640,
              "Your agent re-reads every installed skill's name and description on every single turn — "
              "whether the task needs it or not.",
              29, 900)

    panel(d, (MARGIN, 846, w - MARGIN, 1284), radius=24)
    d.text((MARGIN + 36, 878), "ESTIMATED NATIVE SKILL TOKENS / TURN", font=F(F_MONOB, 17), fill=DIM)
    d.text((MARGIN + 36, 930), "BEFORE", font=F(F_MONOB, 17), fill=MUTED)
    d.text((w - MARGIN - 36, 916), "28,567", font=F(F_MONOB, 54), fill=AMBER, anchor="ra")
    d.rounded_rectangle([MARGIN + 36, 990, w - MARGIN - 36, 1016], radius=13, fill=(52, 40, 18))
    d.rounded_rectangle([MARGIN + 36, 990, w - MARGIN - 36, 1016], radius=13, fill=AMBER)

    d.text((MARGIN + 36, 1052), "AFTER", font=F(F_MONOB, 17), fill=MUTED)
    d.text((w - MARGIN - 36, 1038), "156", font=F(F_MONOB, 54), fill=GREEN, anchor="ra")
    d.rounded_rectangle([MARGIN + 36, 1112, w - MARGIN - 36, 1138], radius=13, fill=(17, 26, 20))
    d.rounded_rectangle([MARGIN + 36, 1112, MARGIN + 52, 1138], radius=8, fill=GREEN)
    d.text((MARGIN + 68, 1110), "−99.5%", font=F(F_MONOB, 22), fill=TEAL)
    d.text((w - MARGIN - 36, 1180), "442-skill Linux inventory · every skill still routable",
           font=F(F_REG, 19), fill=DIM, anchor="ra")

    code_panel(d, (MARGIN, 1324, w - MARGIN, 1434), 'hey-hi-hello status', fs=26)
    d.text((MARGIN, 1464), "Measure your own before/after — not someone else's demo.",
           font=F(F_REG, 21), fill=DIM)

    for i, (label, col) in enumerate([("439 vaulted", TEAL), ("442 / 442 routable", GREEN), ("0 deleted", BLUE)]):
        pill(d, MARGIN + i * 248, 1520, label, F(F_MONOB, 17), col, PANEL, BORDER, padx=16, pady=9)
    footer(d, w, h)
    save(img, "A02-story-token-tax.png")


# ---------------------------------------------------------------- A03
SKILLS = [
    "frontend-ui", "accessibility-audit", "react-performance", "rust-development",
    "python-testing", "go-concurrency", "security-audit", "api-design",
    "database-migrations", "sql-optimization", "docker-deploy", "kubernetes-ops",
    "ci-pipelines", "documentation-writing", "code-review", "debugging",
    "refactoring", "data-analysis", "machine-learning", "mobile-ios",
    "mobile-android", "shell-scripting", "git-workflow", "performance-profiling",
    "logging-observability", "i18n-localization", "graphql-api", "auth-security",
    "testing", "typescript", "postgres", "terraform",
    "redis", "aws", "nextjs", "tailwind",
    "monitoring", "incident-response", "design-systems", "release-notes",
]


def a03():
    w, h = SQ
    img = bg(w, h)
    d = ImageDraw.Draw(img)
    frame(d, w, h)
    header(img, d, w)

    kicker(d, MARGIN, 190, "SKILL AMNESIA")
    headline(d, MARGIN, 226, [("Install 40.", TEXT), ("Remember 3.", TEXT), ("Pay for 37.", AMBER)],
             74, 936, leading=84)
    d.text((MARGIN, 500), "The other 37 still load on every turn.", font=F(F_REG, 28), fill=DIM)

    lit = {1, 19, 20}  # accessibility-audit, mobile-ios, mobile-android
    cols, rows = 10, 4
    cw, ch, gap = 84, 58, 10
    x0, y0 = MARGIN, 560
    for i in range(cols * rows):
        r, c = divmod(i, cols)
        x = x0 + c * (cw + gap)
        y = y0 + r * (ch + gap)
        on = i in lit
        fill = (14, 38, 36) if on else (15, 20, 27)
        outline = TEAL if on else (32, 39, 49)
        d.rounded_rectangle([x, y, x + cw, y + ch], radius=10, fill=fill, outline=outline, width=2 if on else 1)
        parts = SKILLS[i % len(SKILLS)].split("-")
        font = F(F_MONO, 9)
        fg = TEAL if on else (74, 84, 97)
        if len(parts) == 1:
            d.text((x + cw / 2, y + ch / 2), parts[0], font=font, fill=fg, anchor="mm")
        else:
            d.text((x + cw / 2, y + ch / 2 - 6), parts[0], font=font, fill=fg, anchor="mm")
            d.text((x + cw / 2, y + ch / 2 + 6), "-".join(parts[1:]), font=font, fill=fg, anchor="mm")
    d.text((w - MARGIN, 862), "3 still top-of-mind", font=F(F_MONOB, 17), fill=TEAL, anchor="ra")
    d.text((w - MARGIN, 890), "40 installed · 37 invisible", font=F(F_MONO, 15), fill=MUTED, anchor="ra")

    code_y = 948
    d.text((MARGIN, code_y), "$", font=F(F_MONOB, 22), fill=TEAL)
    d.text((MARGIN + 30, code_y), "npm install -g hey-hi-hello", font=F(F_MONO, 22), fill=TEXT)
    footer(d, w, h)
    save(img, "A03-square-skill-amnesia.png")


# ---------------------------------------------------------------- A04
def a04():
    w, h = PORTRAIT
    img = bg(w, h)
    d = ImageDraw.Draw(img)
    frame(d, w, h)
    header(img, d, w, "NOTHING IS DELETED")

    kicker(d, MARGIN, 186, "REVERSIBLE SKILL VAULT")
    headline(d, MARGIN, 222, [("Move 439 out.", TEXT), ("Keep all 442 routable.", TEAL)],
             68, 936, leading=82)
    d.text((MARGIN, 406), "Preview, move, verify, restore — byte-for-byte.", font=F(F_REG, 26), fill=DIM)

    steps = [
        ("vault move --all", "Dry run by default. Zero files touched.", "preview"),
        ("vault move --all --yes", "Offload idle skills to ~/.hey-hi-hello/vault/.", "move"),
        ("SHA-256 manifest", "Every file hashed and recorded in manifest.json.", "verify"),
        ("vault restore --all --yes", "Put everything back exactly as it was.", "restore"),
    ]
    y = 486
    for i, (cmd, desc, tag) in enumerate(steps):
        panel(d, (MARGIN, y, w - MARGIN, y + 142), radius=18, fill=PANEL)
        d.ellipse([MARGIN + 24, y + 38, MARGIN + 66, y + 80], fill=TEAL_DARK, outline=TEAL_LINE, width=2)
        d.text((MARGIN + 45, y + 59), str(i + 1), font=F(F_MONOB, 21), fill=TEAL, anchor="mm")
        d.text((MARGIN + 88, y + 34), cmd, font=F(F_MONO, 24), fill=TEXT)
        d.text((MARGIN + 88, y + 82), desc, font=F(F_REG, 19), fill=DIM)
        d.text((w - MARGIN - 24, y + 42), tag.upper(), font=F(F_MONOB, 13), fill=MUTED, anchor="ra")
        y += 166

    d.text((MARGIN, 1206), "439 moved. 442 discoverable. 0 lost.", font=F(F_MED, 24), fill=TEXT)
    footer(d, w, h)
    save(img, "A04-portrait-vault.png")


# ---------------------------------------------------------------- A05
def a05():
    w, h = SQ
    img = bg(w, h)
    d = ImageDraw.Draw(img)
    frame(d, w, h)
    header(img, d, w, "ONE COMMAND")

    kicker(d, MARGIN, 190, "MULTI-AGENT")
    headline(d, MARGIN, 226, [("Five agents.", TEXT), ("One local router.", TEAL)], 66, 936)

    agents = [
        ("Claude Code", "UserPromptSubmit hook"),
        ("Codex", "~/.codex/hooks.json"),
        ("OpenCode", "local prompt plugin"),
        ("Antigravity", "PreInvocation JSON"),
        ("Cursor", "/hey-hi-hello entry skill"),
    ]
    cx, cy = 198, 648
    d.ellipse([cx - 80, cy - 80, cx + 80, cy + 80], fill=PANEL, outline=TEAL_LINE, width=2)
    logo_tile(img, cx - 54, cy - 54, 108)
    d.text((cx, cy + 98), "router", font=F(F_MONOB, 14), fill=MUTED, anchor="ma")

    row_y = 402
    for i, (name, how) in enumerate(agents):
        y = row_y + i * 102
        x = 340
        arrow(d, cx + 82, cy, x - 10, y + 47, color=(34, 58, 58), width=2, head=7)
        panel(d, (x, y, w - MARGIN, y + 94), radius=16, fill=PANEL)
        d.text((x + 26, y + 18), name, font=F(F_BOLD, 27), fill=TEXT)
        d.text((x + 26, y + 56), how, font=F(F_MONO, 15), fill=DIM)
        col = GREEN if i != 4 else AMBER
        d.ellipse([w - MARGIN - 36, y + 41, w - MARGIN - 24, y + 53], fill=col)

    footer(d, w, h)
    save(img, "A05-square-five-agents.png")


# ---------------------------------------------------------------- A06
def a06():
    w, h = STORY
    img = bg(w, h)
    d = ImageDraw.Draw(img)
    frame(d, w, h)
    header(img, d, w, "100% LOCAL")

    kicker(d, MARGIN, 246, "LOCAL-FIRST BY ARCHITECTURE")
    rows = [("0", "accounts."), ("0", "API keys."), ("0", "background calls.")]
    y = 300
    for num, label in rows:
        d.text((MARGIN, y), num, font=F(F_BOLD, 118), fill=TEAL)
        d.text((MARGIN + 86, y + 42), label, font=F(F_BOLD, 62), fill=TEXT)
        y += 150
    d.text((MARGIN, 760), "Routing happens on your machine. Full stop.", font=F(F_REG, 29), fill=DIM)

    panel(d, (MARGIN, 846, w - MARGIN, 1450), radius=24)
    items = [
        ("Read-only scans", "Never edits your SKILL.md files."),
        ("No script execution", "Bundled skill scripts are never run."),
        ("SHA-hashed prompt dedupe", "No raw prompt text is stored."),
        ("Dry-run vault + manifest", "SHA-256 verification on every move."),
        ("Reviewed by HOL Guard", "command.hey-hi-hello."),
    ]
    yy = 884
    for i, (title, sub) in enumerate(items):
        check(d, MARGIN + 46, yy + 22, 13, TEAL, 2)
        d.text((MARGIN + 78, yy), title, font=F(F_BOLD, 25), fill=TEXT)
        d.text((MARGIN + 78, yy + 36), sub, font=F(F_REG, 19), fill=DIM)
        if i < len(items) - 1:
            d.line([(MARGIN + 40, yy + 82), (w - MARGIN - 40, yy + 82)], fill=(28, 34, 43), width=1)
        yy += 108

    d.text((MARGIN, 1516), "MIT licensed · zero native dependencies · Node.js 20.12+",
           font=F(F_MONO, 18), fill=MUTED)
    footer(d, w, h)
    save(img, "A06-story-local-first.png")


# ---------------------------------------------------------------- A07
def a07():
    w, h = SQ
    img = bg(w, h)
    d = ImageDraw.Draw(img)
    frame(d, w, h)
    header(img, d, w, "OPEN VERIFICATION")

    kicker(d, MARGIN, 190, "HONEST NUMBERS")
    y = headline(d, MARGIN, 226, [("We don't sell", TEXT), ("99% savings.", (120, 128, 140))],
                 78, 936)
    strike_y = y - 78 + 44
    d.line([(MARGIN + 2, strike_y), (MARGIN + 500, strike_y)], fill=RED, width=7)
    paragraph(d, MARGIN, 430,
              "Your savings depend on your inventory. docs/VERIFICATION.md publishes tuning and "
              "blind held-out recall — including where lexical matching misses.",
              27, 920)

    tiles = [
        ("442 skills", "28,567", "156", "tokens / turn"),
        ("1,490 skills · 5 agents", "184,559", "195", "tokens / turn"),
    ]
    for i, (scope, before, after, unit) in enumerate(tiles):
        x = MARGIN + i * 474
        panel(d, (x, 610, x + 450, 822), radius=20)
        d.text((x + 28, 636), scope, font=F(F_MONOB, 15), fill=TEAL)
        d.text((x + 28, 676), before, font=F(F_MONOB, 40), fill=AMBER)
        d.text((x + 28, 726), "→", font=F(F_MONO, 26), fill=MUTED)
        d.text((x + 74, 720), after, font=F(F_MONOB, 44), fill=GREEN)
        d.text((x + 28, 782), unit, font=F(F_REG, 17), fill=DIM)

    d.text((MARGIN, 850), "Estimates from real inventories. Not a guarantee.", font=F(F_REG, 20), fill=MUTED)
    d.text((MARGIN, 906), "Honest engineering > AI hype.", font=F(F_BOLD, 34), fill=TEXT)
    footer(d, w, h)
    save(img, "A07-square-honest-numbers.png")


# ---------------------------------------------------------------- A08
def a08():
    w, h = PORTRAIT
    img = bg(w, h)
    d = ImageDraw.Draw(img)
    frame(d, w, h)
    header(img, d, w, "3 COMMANDS")

    kicker(d, MARGIN, 190, "QUICKSTART")
    headline(d, MARGIN, 226, [("Zero to routed", TEXT), ("in 3 commands.", TEAL)], 68, 936)

    steps = [
        ("npm install -g hey-hi-hello", "Install the CLI. Pure TypeScript, no node-gyp."),
        ("hey-hi-hello init --yes", "Wire the entry skill into every detected agent."),
        ("hey-hi-hello status", "See your inventory and your token baseline."),
    ]
    y = 410
    for i, (cmd, desc) in enumerate(steps):
        panel(d, (MARGIN, y, w - MARGIN, y + 136), radius=18)
        d.ellipse([MARGIN + 26, y + 38, MARGIN + 68, y + 80], fill=TEAL_DARK, outline=TEAL_LINE, width=2)
        d.text((MARGIN + 47, y + 59), str(i + 1), font=F(F_MONOB, 21), fill=TEAL, anchor="mm")
        d.text((MARGIN + 92, y + 32), cmd, font=F(F_MONO, 25), fill=TEXT)
        d.text((MARGIN + 92, y + 80), desc, font=F(F_REG, 19), fill=DIM)
        y += 156

    d.line([(MARGIN, 900), (w - MARGIN, 900)], fill=BORDER, width=1)
    d.text((w / 2, 916), "OR ZERO INSTALL", font=F(F_MONOB, 16), fill=MUTED, anchor="ma")
    code_panel(d, (MARGIN, 960, w - MARGIN, 1090), 'npx hey-hi-hello rank "your task"', fs=28)
    d.text((MARGIN, 1124), "Works across Claude Code, Codex, OpenCode, Antigravity, and Cursor.",
           font=F(F_REG, 21), fill=DIM)
    footer(d, w, h)
    save(img, "A08-portrait-quickstart.png")


# ================================================================ SVG
def _logo_b64() -> str:
    buf = io.BytesIO()
    logo_rgb().save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode("ascii")


LOGO_B64 = _logo_b64()


def esc(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def stext(x, y, s, size, fill=TEXT, weight=400, family="sans", anchor="start",
          spacing=None, opacity=None):
    fam = ("Noto Sans, DejaVu Sans, sans-serif" if family == "sans"
           else "Hack, DejaVu Sans Mono, monospace")
    extra = f' letter-spacing="{spacing}"' if spacing is not None else ""
    op = f' opacity="{opacity}"' if opacity is not None else ""
    return (f'<text x="{x}" y="{y}" font-family="{fam}" font-size="{size}" '
            f'font-weight="{weight}" fill="rgb({fill[0]},{fill[1]},{fill[2]})" '
            f'text-anchor="{anchor}"{extra}{op}>{esc(s)}</text>')


def srect(x, y, w, h, r=16, fill=PANEL, stroke=BORDER, sw=2, opacity=None):
    op = f' opacity="{opacity}"' if opacity is not None else ""
    st = f' stroke="rgb({stroke[0]},{stroke[1]},{stroke[2]})" stroke-width="{sw}"' if stroke else ""
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" '
            f'fill="rgb({fill[0]},{fill[1]},{fill[2]})"{st}{op}/>')


def scircle(cx, cy, r, fill=None, stroke=None, sw=2, opacity=None):
    f = f'fill="rgb({fill[0]},{fill[1]},{fill[2]})"' if fill else 'fill="none"'
    s = f' stroke="rgb({stroke[0]},{stroke[1]},{stroke[2]})" stroke-width="{sw}"' if stroke else ""
    op = f' opacity="{opacity}"' if opacity is not None else ""
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" {f}{s}{op}/>'


def sline(x1, y1, x2, y2, color=BORDER, width=2, dash=None, opacity=None):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    op = f' opacity="{opacity}"' if opacity is not None else ""
    return (f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" '
            f'stroke="rgb({color[0]},{color[1]},{color[2]})" stroke-width="{width}"{d}{op}/>')


def sarrow(x1, y1, x2, y2, color=TEAL_LINE, width=2):
    return (sline(x1, y1, x2, y2, color, width) +
            f'<path d="M {x2} {y2} l -9 -4 l 0 8 z" fill="rgb({color[0]},{color[1]},{color[2]})"/>')


def svg_header(w, label="MIT · LOCAL-FIRST"):
    x = w - 72 - 190
    return f'''<g>
{srect(72, 64, 84, 84, 20, WHITE, None)}
<image x="82" y="72" width="64" height="68" preserveAspectRatio="xMidYMid meet" xlink:href="data:image/png;base64,{LOGO_B64}"/>
{stext(176, 96, "hey-hi-hello", 32, TEXT, 700)}
{stext(177, 124, "local-first skill router", 17, DIM)}
{srect(x, 84, 190, 40, 20, TEAL_DARK, TEAL_LINE, 1)}
{stext(x + 95, 109, label, 14, TEAL, 700, "mono", "middle", 1.2)}
</g>'''


def svg_footer(w, h, left="github.com/zvirox/hey-hi-hello",
               right="zvirox.in/skills/hey-hi-hello"):
    y = h - 72
    return f'''{sline(72, y - 28, w - 72, y - 28, (28, 34, 43), 1)}
{scircle(76, y + 6, 4, TEAL)}
{stext(94, y, left, 16, DIM, 400, "mono")}
{stext(w - 72, y, right, 16, MUTED, 400, "mono", "end")}'''


def svg_doc(w, h, body):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="{w}" height="{h}" viewBox="0 0 {w} {h}">
<defs>
<pattern id="dots" width="40" height="40" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#161C24"/></pattern>
<filter id="glow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="100"/></filter>
<filter id="shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="10" stdDeviation="18" flood-color="#000000" flood-opacity="0.35"/></filter>
<linearGradient id="fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2DD4BF" stop-opacity="0.55"/><stop offset="1" stop-color="#2DD4BF" stop-opacity="0"/></linearGradient>
</defs>
<rect width="100%" height="100%" fill="#090C11"/>
<rect width="100%" height="100%" fill="url(#dots)"/>
<ellipse cx="{w * 0.86}" cy="{h * 0.07}" rx="400" ry="300" fill="#2DD4BF" opacity="0.10" filter="url(#glow)"/>
<ellipse cx="{w * 0.08}" cy="{h * 0.93}" rx="400" ry="300" fill="#58A6FF" opacity="0.08" filter="url(#glow)"/>
<rect x="18" y="18" width="{w - 36}" height="{h - 36}" rx="26" fill="none" stroke="#1B212A" stroke-width="2"/>
{body}
</svg>'''


def svg_save(body, name):
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / name
    path.write_text(body, encoding="utf-8")
    print(f"  {name}  ({path.stat().st_size // 1024} KB)")


def a09():
    w, h = SQ
    b = [svg_header(w)]
    b.append(stext(72, 206, "PROMPT → ROUTE → DELIVER", 16, TEAL, 700, "mono", spacing="2.4"))
    b.append(stext(72, 262, "How a prompt becomes 3 skills.", 54, TEXT, 700))
    b.append(stext(72, 296, "Deterministic, offline, and fast enough to run before every turn.", 20, DIM))

    # 1 prompt
    b.append(srect(72, 330, 936, 92, 16, PANEL))
    b.append(stext(98, 362, "PROMPT", 13, MUTED, 700, "mono", spacing="2"))
    b.append(stext(98, 394, '"review my docker and kubernetes deploy"', 24, TEXT, 400, "mono"))

    b.append(sarrow(540, 422, 540, 452))

    # 2 resolve
    b.append(srect(72, 452, 936, 142, 16, PANEL))
    b.append(stext(98, 484, "1 · RESOLVE ROOTS", 13, TEAL, 700, "mono", spacing="2"))
    roots = ["Project", "Agent", "Global", "Shared", "Vault"]
    for i, root in enumerate(roots):
        x = 98 + i * 178
        b.append(srect(x, 504, 160, 56, 12, PANEL2, BORDER, 1))
        b.append(stext(x + 80, 538, root, 17, TEXT, 500, "mono", "middle"))
    b.append(stext(98, 584, "symlinks canonicalized · trust provenance tagged", 14, MUTED, 400, "mono"))

    b.append(sarrow(540, 594, 540, 624))

    # 3 rank
    b.append(srect(72, 624, 936, 150, 16, PANEL))
    b.append(stext(98, 656, "2 · RANK LOCALLY", 13, TEAL, 700, "mono", spacing="2"))
    b.append(stext(98, 696, "BM25 + field weights · score floor · token budget", 22, TEXT))
    b.append(stext(98, 730, "cached index · dependency resolution · top-k", 16, DIM, 400, "mono"))
    b.append(srect(760, 660, 220, 44, 22, TEAL_DARK, TEAL_LINE, 1))
    b.append(stext(870, 688, "~129 ms warm", 16, TEAL, 700, "mono", "middle"))

    b.append(sarrow(540, 774, 540, 804))

    # 4 deliver
    b.append(srect(72, 804, 936, 116, 16, PANEL))
    b.append(stext(98, 836, "3 · DELIVER ONLY THE FEW", 13, TEAL, 700, "mono", spacing="2"))
    chips = ["docker-deploy", "kubernetes-ops", "code-review"]
    for i, chip in enumerate(chips):
        x = 98 + i * 224
        b.append(srect(x, 854, 208, 44, 10, (14, 38, 36), TEAL_LINE, 1))
        b.append(scircle(x + 18, 876, 5, GREEN))
        b.append(stext(x + 32, 882, chip, 15, TEXT, 500, "mono"))

    b.append(stext(72, 964, "Read-only  ·  zero background calls  ·  zero native dependencies", 16, MUTED, 400, "mono"))
    b.append(svg_footer(w, h))
    svg_save(svg_doc(w, h, "\n".join(b)), "A09-square-architecture.svg")


def a10():
    w, h = STORY
    b = [svg_header(w, "SCALE TEST · 5 AGENTS")]
    b.append(stext(72, 258, "SCALE TEST", 16, TEAL, 700, "mono", spacing="2.4"))
    b.append(stext(72, 330, "1,490 skills.", 82, TEXT, 700))
    b.append(stext(72, 424, "195 tokens.", 82, TEAL, 700))
    b.append(stext(72, 478, "Estimated native skill tokens per turn, after vaulting", 22, DIM))
    b.append(stext(72, 508, "1,485 idle skills across five agents.", 22, DIM))

    b.append(srect(72, 556, 936, 520, 24, PANEL))
    b.append(stext(108, 594, "BEFORE", 15, MUTED, 700, "mono", spacing="2"))
    b.append(stext(108, 654, "184,559", 58, AMBER, 700, "mono"))
    b.append(stext(108, 684, "tokens / turn", 16, DIM, 400, "mono"))
    b.append(srect(108, 708, 864, 26, 13, (52, 40, 18), None))
    b.append(srect(108, 708, 864, 26, 13, AMBER, None))

    b.append(stext(108, 782, "AFTER", 15, MUTED, 700, "mono", spacing="2"))
    b.append(stext(108, 842, "195", 58, GREEN, 700, "mono"))
    b.append(stext(246, 842, "tokens / turn", 16, DIM, 400, "mono"))
    b.append(srect(108, 896, 864, 26, 13, (20, 34, 25), None))
    b.append(srect(108, 896, 8, 26, 4, GREEN, None))
    b.append(stext(972, 918, "0.1% of before", 16, TEAL, 700, "mono", "end"))

    b.append(stext(108, 962, "Same linear scale. The after bar is 8 px because the value is 8 px.", 15, MUTED, 400, "mono"))
    b.append(stext(108, 1000, "1,485 vaulted · 5 kept native · every skill still routable", 17, TEXT))

    b.append(srect(72, 1112, 936, 392, 24, PANEL))
    rows = [
        ("1,485", "idle skills vaulted, 5 kept native"),
        ("129 ms", "median warm rank across 275 skills"),
        ("280", "CI tests on Linux, macOS, and Windows"),
    ]
    yy = 1160
    for i, (num, label) in enumerate(rows):
        b.append(stext(108, yy + 38, num, 34, TEAL, 700, "mono"))
        b.append(stext(300, yy + 36, label, 21, TEXT))
        if i < 2:
            b.append(sline(108, yy + 78, 972, yy + 78, (28, 34, 43), 1))
        yy += 104

    b.append(stext(72, 1564, "From a real five-agent Linux workspace verification.", 16, MUTED, 400, "mono"))
    b.append(svg_footer(w, h))
    svg_save(svg_doc(w, h, "\n".join(b)), "A10-story-scale-proof.svg")


def a11():
    w, h = SQ
    b = [svg_header(w, "5 AGENTS")]
    b.append(stext(72, 206, "COMPATIBILITY", 16, TEAL, 700, "mono", spacing="2.4"))
    b.append(stext(72, 262, "One router. Five agents.", 54, TEXT, 700))
    b.append(stext(72, 296, "One open-source routing layer for your entire coding stack.", 20, DIM))

    b.append(srect(72, 330, 936, 56, 12, PANEL2, None))
    b.append(stext(100, 365, "AGENT", 13, MUTED, 700, "mono", spacing="2"))
    b.append(stext(390, 365, "SETUP", 13, MUTED, 700, "mono", spacing="2"))
    b.append(stext(740, 365, "MECHANISM", 13, MUTED, 700, "mono", spacing="2"))

    rows = [
        ("Claude Code", "init --hook claude", "UserPromptSubmit", GREEN),
        ("Codex", "init --hook codex", "~/.codex/hooks.json", GREEN),
        ("OpenCode", "init --hook opencode", "local prompt plugin", GREEN),
        ("Antigravity", "init --hook antigravity", "PreInvocation JSON", GREEN),
        ("Cursor", "init --yes", "/hey-hi-hello entry skill", AMBER),
    ]
    y = 386
    for i, (agent, setup, mech, dot) in enumerate(rows):
        b.append(srect(72, y, 936, 96, 14, PANEL, None if i else BORDER))
        b.append(scircle(104, y + 48, 7, dot))
        b.append(stext(126, y + 56, agent, 23, TEXT, 700))
        b.append(stext(390, y + 54, setup, 17, TEAL, 500, "mono"))
        b.append(stext(740, y + 54, mech, 16, DIM, 400, "mono"))
        y += 104

    b.append(stext(72, 930, "init --yes discovers every agent automatically.", 18, TEXT))
    b.append(stext(72, 962, "Cursor uses the entry skill because beforeSubmitPrompt cannot inject context yet.", 15, MUTED))
    b.append(svg_footer(w, h))
    svg_save(svg_doc(w, h, "\n".join(b)), "A11-square-compatibility.svg")


def a12():
    w, h = PORTRAIT
    b = [svg_header(w, "CHEAT SHEET")]
    b.append(stext(72, 192, "CHEAT SHEET", 16, TEAL, 700, "mono", spacing="2.4"))
    b.append(stext(72, 254, "The whole CLI,", 62, TEXT, 700))
    b.append(stext(72, 320, "one card.", 62, TEAL, 700))

    rows = [
        ('rank "<task>"', "top matches, scores, and why they fit"),
        ("status", "your inventory and before/after token estimate"),
        ("vault move --all", "dry-run idle skills before touching disk"),
        ("vault restore --all --yes", "byte-for-byte restoration, SHA-256 verified"),
        ('explain <skill> "<task>"', "exact score breakdown and matched fields"),
        ("scan", "duplicates and malformed frontmatter, read-only"),
        ("doctor", "config, hooks, manifest, and cache in one pass"),
        ("init --yes", "wire every detected agent in one command"),
    ]
    y = 366
    for i, (cmd, desc) in enumerate(rows):
        b.append(sline(72, y - 16, 1008, y - 16, (28, 34, 43), 1))
        b.append(stext(72, y + 26, cmd, 23, TEAL, 500, "mono"))
        b.append(stext(72, y + 56, desc, 18, DIM))
        b.append(stext(1008, y + 30, f"{i + 1:02d}", 14, (55, 64, 76), 700, "mono", "end"))
        y += 106

    b.append(stext(72, 1250, "Read-only by default  ·  --json on every command  ·  MIT", 15, MUTED, 400, "mono"))
    b.append(svg_footer(w, h))
    svg_save(svg_doc(w, h, "\n".join(b)), "A12-portrait-cheatsheet.svg")


# ================================================================ motion
def ease(t):
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def ease_io(t):
    t = max(0.0, min(1.0, t))
    return 0.5 - 0.5 * math.cos(math.pi * t)


def mix(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))


def encode(frames_dir: Path, fps: int, base: str, duration: float, gif_width=720):
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg not found on PATH")
    mp4 = OUT / f"{base}.mp4"
    gif = OUT / f"{base}.gif"
    pat = str(frames_dir / "%04d.png")
    subprocess.run(["ffmpeg", "-y", "-framerate", str(fps), "-i", pat,
                    "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p",
                    "-movflags", "+faststart", str(mp4)],
                   check=True, capture_output=True, text=True)
    subprocess.run(["ffmpeg", "-y", "-framerate", str(fps), "-i", pat,
                    "-filter_complex",
                    f"fps=12,scale={gif_width}:-1:flags=lanczos,split[s0][s1];"
                    "[s0]palettegen[p];[s1][p]paletteuse",
                    "-loop", "0", str(gif)],
                   check=True, capture_output=True, text=True)
    print(f"  {base}: {duration:.1f}s -> {mp4.name} ({mp4.stat().st_size // 1024} KB), "
          f"{gif.name} ({gif.stat().st_size // 1024} KB)")


def render_motion(base, size, fps, duration, frame_fn):
    fdir = FRAMES / base
    shutil.rmtree(fdir, ignore_errors=True)
    fdir.mkdir(parents=True, exist_ok=True)
    n = int(round(duration * fps))
    for i in range(n):
        frame_fn(i / fps).save(fdir / f"{i:04d}.png")
    encode(fdir, fps, base, duration)
    shutil.rmtree(fdir, ignore_errors=True)


def a13():
    """Square motion: prompt -> 28 candidates -> 3 selected."""
    w, h = SQ
    fps, dur = 30, 8.0
    names = SKILLS
    chosen = {"docker-deploy", "kubernetes-ops", "code-review"}
    cols, rows = 7, 4
    cw, ch, gap = 124, 62, 10
    gx = (w - (cols * cw + (cols - 1) * gap)) // 2
    gy = 560
    prompt = 'review my docker and kubernetes deploy'

    def draw(t):
        img = bg(w, h)
        d = ImageDraw.Draw(img)
        frame(d, w, h)
        header(img, d, w, "LIVE ROUTING")

        kicker(d, MARGIN, 190, "ONE PROMPT")
        f_head = F(F_BOLD, 64)
        d.text((MARGIN, 222), "One prompt.", font=f_head, fill=TEXT)
        x2 = MARGIN + int(d.textlength("One prompt.", font=f_head)) + 22
        d.text((x2, 222), "Three skills.", font=f_head, fill=TEAL)

        # terminal typing
        type_t = max(0.0, min(1.0, (t - 0.9) / 1.5))
        typed = prompt[: int(len(prompt) * ease(type_t))]
        term_box = (MARGIN, 330, w - MARGIN, 468)
        terminal(d, term_box, [
            [("$ ", TEAL), ("hey-hi-hello rank ", TEXT), ('"' + typed + ('_' if t < 2.6 else '"'), TEXT)],
            [("scanning 28 local SKILL.md files…", MUTED)] if t < 3.2 else
            [("28 discovered  ·  28 eligible  ·  offline", DIM)],
        ], fs=21)

        # chips
        appear = ease((t - 2.2) / 0.9)
        scan_y = gy + (rows * (ch + gap)) * ease_io((t - 3.0) / 1.4)
        sel = ease((t - 4.2) / 0.7)
        dim = 1.0 - 0.82 * sel
        for i in range(cols * rows):
            r, c = divmod(i, cols)
            x = gx + c * (cw + gap)
            y = gy + r * (ch + gap)
            name = names[i % len(names)]
            on = name in chosen
            base_col = (15, 20, 27)
            if appear < 1:
                base_col = mix(BG, base_col, appear)
            if on:
                fill = mix(base_col, (14, 42, 39), sel)
                outline = mix((32, 39, 49), TEAL, sel)
                fg = mix((74, 84, 97), TEAL, sel)
                wd = 1 + round(sel)
            else:
                fill = mix(base_col, BG, 0.82 * sel)
                outline = mix((32, 39, 49), BG, 0.82 * sel)
                fg = mix((74, 84, 97), BG, 0.82 * sel)
                wd = 1
            if appear <= 0:
                continue
            d.rounded_rectangle([x, y, x + cw, y + ch], radius=10, fill=fill, outline=outline, width=wd)
            f = F(F_MONO, 10)
            label = name if d.textlength(name, font=f) <= cw - 12 else name[:12]
            d.text((x + cw / 2, y + ch / 2), label, font=f, fill=fg, anchor="mm")
            if on and sel > 0.05:
                d.ellipse([x + 8, y + 8, x + 14, y + 14], fill=mix((40, 46, 56), GREEN, sel))

        # scanner line
        if 3.0 < t < 4.6:
            sy = int(scan_y)
            if gy - 8 <= sy <= gy + rows * (ch + gap) + 8:
                d.line([(gx - 10, sy), (gx + cols * (cw + gap) - gap + 10, sy)], fill=TEAL, width=3)
                d.line([(gx - 10, sy + 6), (gx + cols * (cw + gap) - gap + 10, sy + 6)], fill=TEAL_LINE, width=1)

        # result strip
        if t > 4.8:
            a = ease((t - 4.8) / 0.5)
            d.text((MARGIN, 880), "3 selected  ·  25 not needed  ·  nothing deleted",
                   font=F(F_MONOB, 17), fill=mix(BG, DIM, a))
        # end card
        if t > 6.2:
            a = ease((t - 6.2) / 0.6)
            img = Image.blend(img, Image.new("RGB", (w, h), (9, 12, 17)), a)
            d = ImageDraw.Draw(img)
            logo_tile(img, w // 2 - 60, 380, 120)
            d.text((w // 2, 590), "Only the few that fit.", font=F(F_BOLD, 48),
                   fill=mix(BG, TEXT, a), anchor="ma")
            d.text((w // 2, 676), "local-first · offline · MIT", font=F(F_MONO, 19),
                   fill=mix(BG, TEAL, a), anchor="ma")
        footer(d, w, h)
        return img

    render_motion("A13-square-routing-motion", SQ, fps, dur, draw)


def ease_typing(t):
    return t


def a14():
    """Story motion: token meter drops 28,567 -> 156."""
    w, h = STORY
    fps, dur = 30, 8.0
    before, after = 28567, 156

    def draw(t):
        img = bg(w, h)
        d = ImageDraw.Draw(img)
        frame(d, w, h)
        header(img, d, w, "MEASURED")

        kicker(d, MARGIN, 360, "THE PER-TURN TOKEN TAX")
        d.text((MARGIN, 402), "442 skills installed.", font=F(F_BOLD, 62), fill=TEXT)
        d.text((MARGIN, 480), "Every turn, they all load.", font=F(F_REG, 29), fill=DIM)

        p = ease_io((t - 1.0) / 3.6)
        val = int(round(before + (after - before) * p))
        col = mix(AMBER, GREEN, p)
        d.text((w / 2, 690), f"{val:,}", font=F(F_MONOB, 148), fill=col, anchor="ma")
        d.text((w / 2, 870), "estimated skill tokens / turn", font=F(F_REG, 26), fill=DIM, anchor="ma")

        # meter
        d.rounded_rectangle([MARGIN, 960, w - MARGIN, 1004], radius=22, fill=(24, 30, 39))
        frac = val / before
        fw = max(10, int((w - 2 * MARGIN) * frac))
        d.rounded_rectangle([MARGIN, 960, MARGIN + fw, 1004], radius=22, fill=col)
        d.text((MARGIN, 1026), "BEFORE  28,567", font=F(F_MONOB, 17), fill=MUTED)
        d.text((w - MARGIN, 1026), "AFTER  156", font=F(F_MONOB, 17), fill=GREEN, anchor="ra")

        # routable chips
        if t > 4.9:
            a = ease((t - 4.9) / 0.6)
            d.text((w / 2, 1180), "Every skill still routable.", font=F(F_BOLD, 42),
                   fill=mix(BG, TEXT, a), anchor="ma")
            chips = ["docker-deploy", "kubernetes-ops", "code-review"]
            for i, chip in enumerate(chips):
                x = MARGIN + i * 300
                d.rounded_rectangle([x, 1250, x + 282, 1312], radius=14,
                                    fill=mix(BG, (14, 38, 36), a),
                                    outline=mix(BG, TEAL_LINE, a), width=2)
                check(d, x + 30, 1281, 8, mix(BG, GREEN, a), 2)
                d.text((x + 52, 1281), chip, font=F(F_MONO, 17),
                       fill=mix(BG, TEAL, a), anchor="lm")
            d.text((w / 2, 1410), "439 vaulted  ·  442 routable  ·  0 deleted",
                   font=F(F_MONOB, 17), fill=mix(BG, MUTED, a), anchor="ma")

        # end card
        if t > 6.0:
            a = ease((t - 6.0) / 0.6)
            img = Image.blend(img, Image.new("RGB", (w, h), (9, 12, 17)), a)
            d = ImageDraw.Draw(img)
            logo_tile(img, w // 2 - 72, 620, 148)
            d.text((w // 2, 876), "Measure yours.", font=F(F_BOLD, 68),
                   fill=mix(BG, TEXT, a), anchor="ma")
            code_panel(d, (MARGIN, 996, w - MARGIN, 1132), "hey-hi-hello status", fs=28)
            d.text((w // 2, 1214), "No fake 99%. Your inventory, your numbers.",
                   font=F(F_REG, 25), fill=mix(BG, DIM, a), anchor="ma")

        footer(d, w, h)
        return img

    render_motion("A14-story-token-meter", STORY, fps, dur, draw)


# ================================================================ video
def a15():
    """24 s vertical explainer with five scenes and a quiet soundtrack."""
    w, h = STORY
    fps, dur = 24, 24.0
    scenes = [(0.0, 4.5), (4.5, 9.5), (9.5, 15.5), (15.5, 20.0), (20.0, 24.0)]

    def scene(idx, t):
        img = bg(w, h)
        d = ImageDraw.Draw(img)
        frame(d, w, h)
        header(img, d, w, ["THE PROBLEM", "THE TAX", "THE FIX", "THE VAULT", "GET STARTED"][idx])

        if idx == 0:
            kicker(d, MARGIN, 300, "SKILL HOARDING")
            headline(d, MARGIN, 340, [("Your AI agent", TEXT), ("has 442 skills.", TEXT),
                                      ("It remembers 3.", TEAL)], 72, 936, leading=88)
            d.text((MARGIN, 652), "50. 150. 400 SKILL.md files. Sound familiar?", font=F(F_REG, 28), fill=DIM)
            cw, ch, gap = 122, 96, 12
            gx, gy = (w - (7 * cw + 6 * gap)) // 2, 716
            for i in range(28):
                r, c = divmod(i, 7)
                x = gx + c * (cw + gap)
                y = gy + r * (ch + gap)
                a = ease((t - 0.3 - i * 0.02) / 0.5)
                if a <= 0:
                    continue
                d.rounded_rectangle([x, y, x + cw, y + ch], radius=12,
                                    fill=mix(BG, (15, 20, 27), a), outline=mix(BG, (32, 39, 49), a), width=2)
                parts = SKILLS[i % len(SKILLS)].split("-")
                f = F(F_MONO, 10)
                fg = mix(BG, (74, 84, 97), a)
                if len(parts) == 1:
                    d.text((x + cw / 2, y + ch / 2), parts[0], font=f, fill=fg, anchor="mm")
                else:
                    d.text((x + cw / 2, y + ch / 2 - 8), parts[0], font=f, fill=fg, anchor="mm")
                    d.text((x + cw / 2, y + ch / 2 + 8), "-".join(parts[1:]), font=f, fill=fg, anchor="mm")
            if t > 1.6:
                a = ease((t - 1.6) / 0.6)
                panel(d, (MARGIN, 1180, w - MARGIN, 1340), radius=22,
                      fill=mix(BG, PANEL, a), outline=mix(BG, BORDER, a))
                stats = [("442", "installed", TEXT), ("3", "remembered", TEAL), ("439", "dead weight", AMBER)]
                for i, (num, label, col) in enumerate(stats):
                    sx = MARGIN + 156 + i * 300
                    d.text((sx, 1240), num, font=F(F_MONOB, 46), fill=mix(BG, col, a), anchor="ma")
                    d.text((sx, 1298), label, font=F(F_REG, 19), fill=mix(BG, DIM, a), anchor="ma")

        elif idx == 1:
            kicker(d, MARGIN, 316, "THE PER-TURN TAX")
            d.text((MARGIN, 360), "Every turn,", font=F(F_BOLD, 76), fill=TEXT)
            d.text((MARGIN, 454), "your agent reads", font=F(F_BOLD, 76), fill=TEXT)
            d.text((MARGIN, 548), "every skill.", font=F(F_BOLD, 76), fill=AMBER)
            p = ease((t - 0.4) / 3.2)
            val = int(28567 * p)
            d.text((w / 2, 790), f"{val:,}", font=F(F_MONOB, 148), fill=mix(AMBER, RED, p), anchor="ma")
            d.text((w / 2, 966), "tokens of context, gone", font=F(F_REG, 28), fill=DIM, anchor="ma")
            d.rounded_rectangle([MARGIN, 1050, w - MARGIN, 1086], radius=18, fill=(24, 30, 39))
            fw = max(10, int((w - 2 * MARGIN) * val / 28567))
            d.rounded_rectangle([MARGIN, 1050, MARGIN + fw, 1086], radius=18, fill=mix(AMBER, RED, p))
            d.text((MARGIN, 1106), "0", font=F(F_MONOB, 16), fill=MUTED)
            d.text((w - MARGIN, 1106), "28,567 tokens / turn", font=F(F_MONOB, 16), fill=DIM, anchor="ra")
            d.text((w / 2, 1236), "Skills you aren't using still", font=F(F_REG, 27), fill=MUTED, anchor="ma")
            d.text((w / 2, 1280), "cost you every single turn.", font=F(F_REG, 27), fill=MUTED, anchor="ma")

        elif idx == 2:
            kicker(d, MARGIN, 310, "LOCAL ROUTING")
            d.text((MARGIN, 354), "Route only", font=F(F_BOLD, 76), fill=TEXT)
            d.text((MARGIN, 444), "what fits.", font=F(F_BOLD, 76), fill=TEAL)
            prompt = 'review my docker and kubernetes deploy'
            typed = prompt[: int(len(prompt) * ease((t - 0.4) / 1.6))]
            terminal(d, (MARGIN, 590, w - MARGIN, 778), [
                [("$ ", TEAL), ("hey-hi-hello rank ", TEXT), ('"' + typed + '"', TEXT)],
                [("28 discovered  ·  3 selected  ·  offline", DIM)],
            ], fs=21)
            for i, chip in enumerate(["docker-deploy", "kubernetes-ops", "code-review"]):
                a = ease((t - 2.4 - i * 0.25) / 0.5)
                if a <= 0:
                    continue
                y = 840 + i * 118
                d.rounded_rectangle([MARGIN, y, w - MARGIN, y + 96], radius=16,
                                    fill=mix(BG, (14, 38, 36), a), outline=mix(BG, TEAL_LINE, a), width=2)
                check(d, MARGIN + 50, y + 48, 12, mix(BG, GREEN, a), 3)
                d.text((MARGIN + 84, y + 48), chip, font=F(F_MONO, 26), fill=mix(BG, TEXT, a), anchor="lm")
                d.text((w - MARGIN - 32, y + 48), "selected", font=F(F_MONO, 16), fill=mix(BG, TEAL, a), anchor="rm")
            if t > 4.2:
                a = ease((t - 4.2) / 0.5)
                d.text((w / 2, 1276), "~129 ms warm. Before you finish typing.",
                       font=F(F_REG, 25), fill=mix(BG, DIM, a), anchor="ma")

        elif idx == 3:
            kicker(d, MARGIN, 300, "REVERSIBLE VAULT")
            d.text((MARGIN, 344), "Vault the rest.", font=F(F_BOLD, 74), fill=TEXT)
            d.text((MARGIN, 434), "Keep it routable.", font=F(F_BOLD, 74), fill=TEAL)
            p = ease_io((t - 1.0) / 2.4)
            val = int(28567 + (156 - 28567) * p)
            d.text((w / 2, 720), f"{val:,}", font=F(F_MONOB, 136), fill=mix(AMBER, GREEN, p), anchor="ma")
            d.text((w / 2, 884), "estimated skill tokens / turn", font=F(F_REG, 26), fill=DIM, anchor="ma")
            d.rounded_rectangle([MARGIN, 970, w - MARGIN, 1012], radius=21, fill=(24, 30, 39))
            fw = max(10, int((w - 2 * MARGIN) * val / 28567))
            d.rounded_rectangle([MARGIN, 970, MARGIN + fw, 1012], radius=21, fill=mix(AMBER, GREEN, p))
            d.text((MARGIN, 1034), "28,567 before", font=F(F_MONOB, 16), fill=MUTED)
            d.text((w - MARGIN, 1034), "156 after", font=F(F_MONOB, 16), fill=GREEN, anchor="ra")
            for i, line in enumerate(["dry-run first  ·  0 files touched",
                                      "SHA-256 manifest  ·  byte-for-byte restore"]):
                ly = 1124 + i * 56
                check(d, MARGIN + 12, ly, 10, TEAL, 2)
                d.text((MARGIN + 38, ly), line, font=F(F_MONO, 22), fill=TEAL, anchor="lm")
            if t > 1.4:
                a = ease((t - 1.4) / 0.6)
                stats = [("439", "vaulted"), ("442", "routable"), ("0", "lost")]
                for i, (num, label) in enumerate(stats):
                    x = MARGIN + i * 318
                    panel(d, (x, 1260, x + 300, 1420), radius=20,
                          fill=mix(BG, PANEL, a), outline=mix(BG, BORDER, a))
                    d.text((x + 150, 1318), num, font=F(F_MONOB, 48),
                           fill=mix(BG, TEAL if i != 2 else GREEN, a), anchor="ma")
                    d.text((x + 150, 1376), label, font=F(F_REG, 21), fill=mix(BG, DIM, a), anchor="ma")

        else:
            logo_tile(img, w // 2 - 88, 510, 176)
            d.text((w // 2, 780), "hey-hi-hello", font=F(F_BOLD, 78), fill=TEXT, anchor="ma")
            d.text((w // 2, 900), "Local-first skill routing.", font=F(F_REG, 34), fill=TEAL, anchor="ma")
            d.text((w // 2, 1030), "Offline. Read-only. MIT.", font=F(F_REG, 28), fill=DIM, anchor="ma")
            d.text((w // 2, 1090), "Five agents. One router.", font=F(F_REG, 28), fill=DIM, anchor="ma")
            code_panel(d, (MARGIN, 1170, w - MARGIN, 1310), 'npx hey-hi-hello rank "your task"', fs=27)
            d.text((w // 2, 1390), "github.com/zvirox/hey-hi-hello", font=F(F_MONO, 19), fill=MUTED, anchor="ma")

        footer(d, w, h)
        return img

    def frame_fn(t):
        for i, (a, b) in enumerate(scenes):
            if a <= t < b:
                cur = scene(i, t - a)
                # crossfade in
                if i > 0 and t - a < 0.45:
                    prev = scene(i - 1, scenes[i - 1][1] - scenes[i - 1][0])
                    k = ease((t - a) / 0.45)
                    return Image.blend(prev, cur, k)
                return cur
        return scene(len(scenes) - 1, scenes[-1][1] - scenes[-1][0])

    fdir = FRAMES / "A15-story-explainer"
    shutil.rmtree(fdir, ignore_errors=True)
    fdir.mkdir(parents=True, exist_ok=True)
    n = int(round(dur * fps))
    for i in range(n):
        frame_fn(i / fps).save(fdir / f"{i:04d}.png")

    # quiet soundtrack: warm pad + soft UI ticks
    audio = FRAMES / "A15-story-explainer.wav"
    make_audio(audio, dur)
    mp4 = OUT / "A15-story-explainer.mp4"
    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-framerate", str(fps), "-i", str(fdir / "%04d.png"),
                    "-i", str(audio), "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p",
                    "-movflags", "+faststart", "-c:a", "aac", "-b:a", "128k", "-shortest", str(mp4)],
                   check=True, capture_output=True, text=True)
    print(f"  A15-story-explainer: {dur:.0f}s -> {mp4.name} ({mp4.stat().st_size // 1024} KB)")
    shutil.rmtree(fdir, ignore_errors=True)
    audio.unlink(missing_ok=True)


def make_audio(path: Path, dur: float, rate=44100):
    """Subtle A-minor pad with soft ticks. Kept deliberately quiet."""
    import array
    import wave

    n = int(dur * rate)
    buf = array.array("h", [0]) * n
    freqs = [(110.0, 0.030), (164.81, 0.020), (220.0, 0.012), (329.63, 0.006)]
    for i in range(n):
        t = i / rate
        env = min(1.0, t / 2.0) * min(1.0, (dur - t) / 2.0)
        lfo = 0.85 + 0.15 * math.sin(2 * math.pi * 0.07 * t)
        s = sum(a * math.sin(2 * math.pi * f * t) for f, a in freqs) * env * lfo
        buf[i] = int(max(-1, min(1, s)) * 32767)
    # ticks at scene boundaries
    for at in (0.35, 4.5, 9.5, 15.5, 20.0):
        start = int(at * rate)
        for j in range(int(0.035 * rate)):
            if start + j >= n:
                break
            env = math.exp(-j / (0.008 * rate))
            buf[start + j] = int(max(-32768, min(32767, buf[start + j] + 0.10 * env * 32767 *
                                                   math.sin(2 * math.pi * 1800 * j / rate))))
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(rate)
        f.writeframes(buf.tobytes())


# ================================================================ main
ASSETS = {
    "A01": a01, "A02": a02, "A03": a03, "A04": a04, "A05": a05,
    "A06": a06, "A07": a07, "A08": a08, "A09": a09, "A10": a10,
    "A11": a11, "A12": a12, "A13": a13, "A14": a14, "A15": a15,
}


def main():
    want = [a.upper() for a in sys.argv[1:]] or list(ASSETS)
    OUT.mkdir(parents=True, exist_ok=True)
    for key in want:
        if key not in ASSETS:
            raise SystemExit(f"unknown asset {key}; choose from {', '.join(ASSETS)}")
        print(f"[{key}]")
        ASSETS[key]()


if __name__ == "__main__":
    main()
