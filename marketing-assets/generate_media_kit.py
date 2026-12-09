#!/usr/bin/env python3
"""Generate the hey-hi-hello media kit (M1-M11) from hey-hi-hello-tweets.md section 2.

Spec: 1280x720, dark bg #0D1117, text #E6EDF3, accents green/blue/amber,
terminal font Hack (closest installed mono to JetBrains Mono/Fira Code),
titles Fira Sans Bold. Animated assets are rendered frame-by-frame with Pillow
and encoded to MP4 (H.264) + GIF with ffmpeg. Terminal outputs are abridged
from real runs against the repo's sample skills in a throwaway HOME
(2026-12-09, v1.0.1); private paths are shortened.

Requires: Python 3 + Pillow (`pip install pillow`), ffmpeg on PATH.
Usage:  python3 generate_media_kit.py            # all assets
        python3 generate_media_kit.py M1 M4 ...  # selected assets
"""

import math
import re
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
OUT = SCRIPT_DIR
TMPROOT = Path("/tmp/opencode/mediakit-frames")

W, H = 1280, 720
BG = (13, 17, 23)
PANEL = (22, 27, 34)
PANEL2 = (28, 34, 43)
BORDER = (48, 54, 61)
TEXT = (230, 237, 243)
DIM = (139, 148, 158)
GREEN = (63, 185, 80)
BLUE = (88, 166, 255)
AMBER = (210, 153, 34)
RED = (248, 81, 73)
GREYBAR = (110, 118, 129)

FONT_CANDIDATES = {
    "sans": ["/usr/share/fonts/TTF/FiraSans-Regular.ttf", "/usr/share/fonts/TTF/DejaVuSans.ttf"],
    "sans_bold": ["/usr/share/fonts/TTF/FiraSans-Bold.ttf", "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf"],
    "sans_semi": ["/usr/share/fonts/TTF/FiraSans-SemiBold.ttf", "/usr/share/fonts/TTF/FiraSans-Bold.ttf"],
    "mono": ["/usr/share/fonts/TTF/Hack-Regular.ttf", "/usr/share/fonts/TTF/DejaVuSansMono.ttf"],
    "mono_bold": ["/usr/share/fonts/TTF/Hack-Bold.ttf", "/usr/share/fonts/TTF/DejaVuSansMono-Bold.ttf"],
}


def _font_path(kind):
    for p in FONT_CANDIDATES[kind]:
        if Path(p).exists():
            return p
    raise FileNotFoundError(f"no font for {kind}")


def F(kind, size):
    return ImageFont.truetype(_font_path(kind), size)


LOGO_PATH = PROJECT_ROOT / ".github" / "assets" / "logo.png"
_LOGO = Image.open(LOGO_PATH).convert("RGBA") if LOGO_PATH.exists() else None


def draw_logo(img, x, y, size):
    if _LOGO is None:
        return
    logo = _LOGO.resize((size, size), Image.LANCZOS)
    img.paste(logo, (x, y), logo.split()[3])


def new_frame():
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([18, 18, W - 18, H - 18], radius=18, outline=(33, 38, 45), width=2)
    return img, d


def brand(img, d):
    draw_logo(img, 40, 34, 46)
    d.text((98, 44), "hey-hi-hello", font=F("sans_bold", 26), fill=TEXT)


def tw(d, s, font):
    return d.textlength(s, font=font)


def clamp(v, lo=0.0, hi=1.0):
    return max(lo, min(hi, v))


def ease_out(p):
    return 1 - (1 - p) ** 3


def wrap_lines(d, s, font, max_w):
    lines, cur = [], ""
    for word in s.split():
        trial = f"{cur} {word}".strip()
        if tw(d, trial, font) <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def draw_wrapped(d, x, y, s, font, fill, max_w, line_h=None, align="left"):
    if line_h is None:
        line_h = font.size + 8
    yy = y
    for line in wrap_lines(d, s, font, max_w):
        if align == "center":
            d.text((x + max_w / 2, yy), line, font=font, fill=fill, anchor="mt")
        else:
            d.text((x, yy), line, font=font, fill=fill)
        yy += line_h
    return yy


def chip(d, x, y, label, font, fg=TEXT, outline=BORDER, fill=PANEL, pad_x=20, pad_y=11):
    w = tw(d, label, font) + pad_x * 2
    h = font.size + pad_y * 2
    d.rounded_rectangle([x, y, x + w, y + h], radius=h // 2, fill=fill, outline=outline, width=2)
    d.text((x + w / 2, y + h / 2), label, font=font, fill=fg, anchor="mm")
    return w, h


def arrow_right(d, x, y, color=BLUE, length=34):
    d.line([(x, y), (x + length, y)], fill=color, width=4)
    d.polygon([(x + length, y - 8), (x + length + 12, y), (x + length, y + 8)], fill=color)


def caption_pill(d, text):
    if not text:
        return
    font = F("sans_bold", 27)
    w = tw(d, text, font) + 56
    x = (W - w) / 2
    y = H - 74
    d.rounded_rectangle([x, y, x + w, y + 52], radius=26, fill=(28, 34, 43), outline=AMBER, width=2)
    d.text((W / 2, y + 27), text, font=font, fill=TEXT, anchor="mm")


def center_text(d, y, s, font, fill):
    d.text((W / 2, y), s, font=font, fill=fill, anchor="mt")


# ---------------- ffmpeg encoding ----------------

def encode_frames(frames_dir, fps, base, duration):
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg not found on PATH")
    mp4 = OUT / f"{base}.mp4"
    gif = OUT / f"{base}.gif"
    pat = str(frames_dir / "%04d.png")
    subprocess.run(
        ["ffmpeg", "-y", "-framerate", str(fps), "-i", pat,
         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
         "-vf", "scale=1280:720", str(mp4)],
        check=True, capture_output=True, text=True)
    subprocess.run(
        ["ffmpeg", "-y", "-framerate", str(fps), "-i", pat,
         "-filter_complex", "fps=12,scale=1280:720:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse",
         "-loop", "0", str(gif)],
        check=True, capture_output=True, text=True)
    print(f"  {base}: {duration:.1f}s -> {mp4.name} ({mp4.stat().st_size//1024} KB), {gif.name} ({gif.stat().st_size//1024} KB)")


def render_anim(base, frame_fn, duration, fps=10):
    frames_dir = TMPROOT / base.replace("/", "_")
    if frames_dir.exists():
        shutil.rmtree(frames_dir)
    frames_dir.mkdir(parents=True)
    n = int(duration * fps)
    for i in range(n):
        img = frame_fn(i / fps)
        img.save(frames_dir / f"{i:04d}.png")
    encode_frames(frames_dir, fps, base, duration)
    shutil.rmtree(frames_dir)


def save_png(base, frame_fn, t):
    img = frame_fn(t)
    out = OUT / f"{base}.png"
    img.save(out)
    print(f"  {base}.png ({out.stat().st_size//1024} KB)")


# ---------------- terminal animator ----------------

COLORS = {"text": TEXT, "dim": DIM, "green": GREEN, "blue": BLUE, "amber": AMBER, "red": RED, "bold": TEXT}


def draw_terminal(img, d, lines, caption=None, blink=False, box=(64, 52, 1216, 622)):
    x0, y0, x1, y1 = box
    d.rounded_rectangle([x0, y0, x1, y1], radius=16, fill=(10, 13, 18), outline=BORDER, width=2)
    d.line([(x0, y0 + 46), (x1, y0 + 46)], fill=BORDER, width=2)
    for i, c in enumerate([RED, AMBER, GREEN]):
        cx = x0 + 30 + i * 28
        d.ellipse([cx, y0 + 15, cx + 16, y0 + 31], fill=c)
    d.text(((x0 + x1) / 2, y0 + 8), "bash - hey-hi-hello", font=F("mono", 22), fill=DIM, anchor="mt")
    font = F("mono", 25)
    line_h = 35
    visible = lines[-15:]
    yy = y0 + 66
    for txt, col in visible:
        d.text((x0 + 28, yy), txt, font=font, fill=COLORS.get(col, TEXT))
        yy += line_h
    if blink:
        d.rectangle([x0 + 28, yy + 2, x0 + 42, yy + 26], fill=GREEN)
    if caption:
        caption_pill(d, caption)


class TerminalAnim:
    """steps: list of (cmd, [(text, color), ...], caption, dwell_seconds)"""

    def __init__(self, steps):
        self.steps = steps
        self.segments = []  # (start, end, kind, idx)
        t = 0.0
        for i, (cmd, out, cap, dwell) in enumerate(steps):
            type_dur = max(0.7, len(cmd) / 42.0)
            out_dur = 0.6 + 0.16 * len(out)
            self.segments.append((t, t + type_dur, "type", i))
            t += type_dur
            self.segments.append((t, t + out_dur, "out", i))
            t += out_dur
            self.segments.append((t, t + dwell, "dwell", i))
            t += dwell
        self.duration = t

    def frame(self, t):
        img, d = new_frame()
        lines = []
        caption = self.steps[-1][2] if self.steps else None
        t = min(t, self.duration - 0.001)
        for (s0, s1, kind, i) in self.segments:
            if t < s0:
                break
            cmd, out, cap, dwell = self.steps[i]
            caption = cap
            if kind == "type":
                if t < s1:
                    chars = int((t - s0) / max(s1 - s0, 0.01) * len(cmd))
                    lines.append((f"$ {cmd[:chars]}", "text"))
                    break
                lines.append((f"$ {cmd}", "text"))
                continue
            # cmd line already appended by the preceding type segment
            if kind == "out":
                if t < s1:
                    shown = int((t - s0) / max(s1 - s0, 0.01) * len(out))
                    shown = max(0, min(len(out), shown + (1 if t > s0 else 0)))
                    lines.extend(out[:shown])
                    break
                lines.extend(out)
                continue
            # dwell: cmd + full output already appended by type/out segments
            if t < s1:
                break
        draw_terminal(img, d, lines, caption=caption, blink=(int(t * 2) % 2 == 0))
        return img


def terminal_asset(base, steps, end_png=None):
    anim = TerminalAnim(steps)
    render_anim(base, anim.frame, anim.duration, fps=10)
    if end_png:
        save_png(end_png, anim.frame, anim.duration - 0.05)


# ---------------- sample card data (real descriptions) ----------------

def sample_cards(limit=14):
    cards = []
    skills_dir = PROJECT_ROOT / "tests" / "eval" / "skills"
    for skill_dir in sorted(skills_dir.iterdir())[:limit]:
        md = skill_dir / "SKILL.md"
        desc = ""
        if md.exists():
            m = re.search(r"^description:\s*(.+)$", md.read_text(errors="replace"), re.M)
            if m:
                desc = m.group(1).strip().strip('"')[:64]
        cards.append((skill_dir.name, desc or "installed skill"))
    return cards


# ---------------- M1: Skill Pile ----------------

def m1_frame(t):
    img, d = new_frame()
    brand(img, d)
    # scroll offset
    if t < 2:
        off = 140 * t
    elif t < 4:
        off = 280
    elif t < 6:
        off = 280 + 320 * (t - 4)
    else:
        off = 920
    names = [p.name for p in sorted((PROJECT_ROOT / "tests" / "eval" / "skills").iterdir()) if p.is_dir()]
    names = (names * 3)
    row_h = 40
    font = F("mono", 26)
    start_y = 130 - off
    if t < 6:
        for i, name in enumerate(names):
            y = start_y + i * row_h
            if y < 100 or y > 610:
                continue
            d.text((80, y), "~/.claude/skills/", font=font, fill=DIM)
            xname = 80 + tw(d, "~/.claude/skills/", font)
            d.text((xname, y), name + "/", font=font, fill=BLUE if i % 3 == 0 else TEXT)
    count = min(170, int(t * 85)) if t < 2 else 170
    chip(d, 980, 96, f"{count}+ skills", F("sans_bold", 26), fg=AMBER, outline=AMBER)
    if 2 <= t < 6:
        spots = [(920, 190), (1080, 300), (860, 380), (1020, 480), (760, 250), (1140, 200), (980, 560), (700, 470)]
        nq = 3 if t < 4 else 8
        for (qx, qy) in spots[:nq]:
            d.text((qx, qy), "?", font=F("sans_bold", 54), fill=AMBER)
    if 2 <= t < 4:
        caption_pill(d, "Which one handles accessibility?")
    if t >= 6:
        p = clamp((t - 6) / 0.8)
        d.rounded_rectangle([90, 150, 1190, 560], radius=24, fill=BG, outline=GREEN, width=3)
        center_text(d, 250, "Skills you can't remember", F("sans_bold", 58), TEXT)
        center_text(d, 330, "= skills you don't use.", F("sans_bold", 58), GREEN)
        if p < 1:
            center_text(d, 430, "hey-hi-hello finds them for you", F("mono", 30), DIM)
    return img


# ---------------- M2: Token Meter ----------------

def m2_tokens(t):
    if t < 1:
        return 0
    if t < 5:
        return int(1002 * ease_out(clamp((t - 1) / 4)))
    if t < 8:
        p = ease_out(clamp((t - 5) / 3))
        return int(1002 + (39 - 1002) * p)
    return 39


def m2_frame(t):
    img, d = new_frame()
    brand(img, d)
    center_text(d, 96, "Every turn, your agent reads every skill", F("sans_bold", 36), TEXT)
    tok = m2_tokens(t)
    # meter
    d.rounded_rectangle([240, 170, 1040, 206], radius=18, fill=PANEL, outline=BORDER, width=2)
    fill_w = int(800 * clamp(tok / 1100))
    col = RED if tok > 700 else (AMBER if tok > 200 else GREEN)
    if fill_w > 10:
        d.rounded_rectangle([240, 170, 240 + fill_w, 206], radius=18, fill=col)
    d.text((1065, 178), f"~{tok:,} tok", font=F("mono_bold", 30), fill=col)
    d.text((640, 216), "name + description · estimate", font=F("mono", 22), fill=DIM, anchor="mt")
    # box
    d.rounded_rectangle([170, 280, 1000, 580], radius=20, fill=PANEL, outline=BLUE, width=3)
    d.text((200, 296), "Every turn", font=F("sans_bold", 30), fill=BLUE)
    cards = sample_cards(9)
    # vault door on right (drawn after cards so swept cards slide behind it)
    vx = 1060 - (140 if t >= 5 else 0) * ease_out(clamp((t - 5) / 1.5)) if t >= 5 else 1120
    # cards into box
    if t >= 1:
        if t < 5:
            inserted = clamp((t - 1) / 4) * 9
        elif t < 8:
            inserted = 9
        else:
            inserted = 0
        sweep = ease_out(clamp((t - 5) / 3)) if t >= 5 else 0
        for i, (name, desc) in enumerate(cards):
            frac = inserted - i
            if frac <= 0:
                continue
            col_i, row_i = i % 3, i // 3
            base_x = 200 + col_i * 270
            base_y = 350 + row_i * 72
            drop = int((1 - frac) * 20) if frac < 1 else 0
            x = base_x + int(sweep * 760)
            y = base_y - drop
            if x > vx + 120:
                continue
            d.rounded_rectangle([x, y, x + 240, y + 60], radius=12, fill=(13, 17, 23), outline=BORDER, width=2)
            d.text((x + 14, y + 6), name, font=F("sans_bold", 21), fill=TEXT)
            short = desc if len(desc) <= 24 else desc[:20].rstrip() + "..."
            d.text((x + 14, y + 34), short, font=F("sans", 17), fill=DIM)
    d.rounded_rectangle([vx, 320, vx + 150, 520], radius=18, fill=PANEL2, outline=GREEN, width=3)
    d.ellipse([vx + 50, 380, vx + 100, 430], outline=GREEN, width=5)
    d.text((vx + 75, 460), "vault", font=F("mono_bold", 24), fill=GREEN, anchor="mt")
    if 1 <= t < 5:
        caption_pill(d, "Needed or not.")
    if 5 <= t < 8:
        center_text(d, 600, "Repo sample set, 29 skills (estimate)", F("sans_bold", 26), GREEN)
    if t >= 8:
        d.rounded_rectangle([240, 220, 1040, 480], radius=24, fill=BG, outline=GREEN, width=3)
        center_text(d, 300, "Your number:", F("sans_bold", 44), TEXT)
        center_text(d, 370, "hey-hi-hello status", F("mono_bold", 46), GREEN)
    return img


# ---------------- M4: Launch hero ----------------

def m4_frame(t):
    img, d = new_frame()
    scale = 0.6 + 0.4 * ease_out(clamp(t / 0.5))
    draw_logo(img, 70, 60, int(150 * scale))
    headline = "Finds the right AI skill for your task, automatically."
    words = headline.split()
    shown = int(clamp((t - 0.3) / 1.7) * len(words))
    partial = " ".join(words[:shown])
    draw_wrapped(d, 255, 86, partial, F("sans_bold", 46), TEXT, 950, line_h=58)
    chips = [
        "Describe a task -> the 2-3 skills that fit",
        "Vault: unused skills out of the prompt",
        "Auto mode: no typing in Claude Code",
    ]
    for i, label in enumerate(chips):
        appear = 2.0 + i * 1.3
        p = ease_out(clamp((t - appear) / 0.4))
        if p <= 0:
            continue
        x = 150 + int((1 - p) * 220)
        y = 270 + i * 86
        d.rounded_rectangle([x, y, x + 980, y + 64], radius=32, fill=PANEL, outline=GREEN if i == 0 else BORDER, width=2)
        d.text((x + 34, y + 30), label, font=F("sans_semi", 30), fill=TEXT, anchor="lm")
    # install line types in 6-7.5s
    cmd = "npm install -g hey-hi-hello"
    n = int(clamp((t - 6) / 1.5) * len(cmd))
    if t >= 6:
        d.rounded_rectangle([300, 548, 980, 612], radius=14, fill=(10, 13, 18), outline=BORDER, width=2)
        d.text((330, 564), "$ " + cmd[:n], font=F("mono", 30), fill=GREEN)
    if t >= 7.6:
        url = "github.com/zvirox/hey-hi-hello"
        uf = F("mono", 28)
        total_w = tw(d, url, uf) + 110
        x = (W - total_w) / 2
        d.text((x, 632), url, font=uf, fill=BLUE)
        chip(d, x + tw(d, url, uf) + 24, 626, "v1.0", F("sans_bold", 24), fg=BG, outline=GREEN, fill=GREEN)
    return img


# ---------------- M5: Shield ----------------

def m5a_frame(t):
    img, d = new_frame()
    brand(img, d)
    center_text(d, 96, "Your prompts are your business", F("sans_bold", 40), TEXT)
    # laptop
    d.rounded_rectangle([400, 180, 880, 460], radius=20, fill=PANEL, outline=TEXT, width=4)
    d.rounded_rectangle([420, 200, 860, 440], radius=12, fill=(10, 13, 18), outline=BORDER, width=2)
    d.arc([560, 240, 720, 380], start=30, end=320, fill=GREEN, width=9)
    d.polygon([(700, 330), (728, 352), (694, 362)], fill=GREEN)
    center_text(d, 292, "local", F("mono_bold", 34), GREEN)
    d.polygon([(340, 460), (940, 460), (980, 500), (300, 500)], outline=TEXT, fill=PANEL)
    # cloud with red cross (filled union, no internal outlines)
    d.rounded_rectangle([905, 140, 1125, 205], radius=30, fill=PANEL2)
    d.ellipse([920, 105, 1045, 190], fill=PANEL2)
    d.ellipse([985, 80, 1120, 180], fill=PANEL2)
    d.ellipse([905, 135, 1025, 205], fill=PANEL2)
    d.line([(990, 120), (1060, 185)], fill=RED, width=9)
    d.line([(1060, 120), (990, 185)], fill=RED, width=9)
    labels = ["No account", "No telemetry", "Prompts never stored", "scan and rank are read-only"]
    total = sum(tw(d, s, F("sans_bold", 24)) + 48 for s in labels) + 18 * (len(labels) - 1)
    x = (W - total) / 2
    for i, s in enumerate(labels):
        if t < 1.0 + i * 0.9:
            continue
        w, h = chip(d, x, 545, s, F("sans_bold", 24), fg=GREEN, outline=GREEN)
        x += w + 18
    return img


def m5c_frame(t):
    img, d = new_frame()
    brand(img, d)
    center_text(d, 80, "If something breaks, it gets out of the way", F("sans_bold", 36), TEXT)

    def flow(y, label, steps, delay):
        d.text((70, y), label, font=F("sans_bold", 26), fill=BLUE)
        x = 70
        yy = y + 58
        total_w = 1140
        gap = 46
        bw = (total_w - gap * (len(steps) - 1)) // len(steps)
        for i, s in enumerate(steps):
            if t >= delay + i * 1.1:
                p = ease_out(clamp((t - delay - i * 1.1) / 0.35))
                bx = x + int((1 - p) * 60)
                d.rounded_rectangle([bx, yy, bx + bw, yy + 78], radius=14, fill=PANEL, outline=GREEN, width=2)
                draw_wrapped(d, bx + 18, yy + 14, s, F("mono", 25), TEXT, bw - 36, line_h=32)
            if i < len(steps) - 1:
                arrow_right(d, x + bw + 6, yy + 39)
            x += bw + gap.x if False else bw + gap

    flow(180, "Hook fails:", ["hook error", "prints nothing", "prompt goes through untouched"], 0.5)
    flow(420, "Install / remove:", ["init --hook claude", "settings backed up", "--remove", "restored exactly"], 4.2)
    return img


# ---------------- M6: Automatic mode ----------------

def m6_frame(timer=False):
    def frame(t):
        img, d = new_frame()
        brand(img, d)
        d.text((1240, 52), "Illustration - real hint text", font=F("sans", 21), fill=DIM, anchor="rt")
        # left: typed task
        d.text((80, 110), "You type:", font=F("sans_bold", 28), fill=TEXT)
        d.rounded_rectangle([70, 160, 610, 340], radius=16, fill=PANEL, outline=BORDER, width=2)
        task = "the pod keeps crash looping with OOMKilled"
        n = int(clamp(t / 3) * len(task))
        draw_wrapped(d, 100, 190, task[:n], F("sans", 30), TEXT, 480, line_h=40)
        if t < 3.5:
            d.rectangle([100, 292, 118, 320], fill=GREEN)
        # right: hint block
        d.text((680, 110), "hey-hi-hello adds:", font=F("sans_bold", 28), fill=GREEN)
        if t >= 3.5:
            p = ease_out(clamp((t - 3.5) / 0.5))
            y = 160 + int((1 - p) * 40)
            d.rounded_rectangle([660, y, 1220, y + 230], radius=16, fill=(10, 13, 18), outline=GREEN, width=2)
            lines = [
                "Relevant skills for this task",
                "(read before starting):",
                "- kubernetes-ops",
                "  ~/.claude/skills/",
                "  kubernetes-ops/SKILL.md",
            ]
            yy = y + 28
            for ln in lines:
                col = GREEN if ln.startswith("-") else TEXT
                fnt = F("mono_bold", 25) if ln.startswith("-") else F("mono", 25)
                d.text((695, yy), ln, font=fnt, fill=col)
                yy += 42
        if timer:
            chip(d, 470, 470, "about 100 ms (repo tests)", F("sans_bold", 28), fg=AMBER, outline=AMBER)
        caption_pill(d, "No /hey-hi-hello. No skill names.")
        return img

    return frame


# ---------------- M9: info cards ----------------

def fit_font(d, labels, kind, start_size, max_total_w, pad=18, gap=16):
    size = start_size
    while size > 16:
        font = F(kind, size)
        total = sum(tw(d, s, font) + pad * 2 for s in labels) + gap * (len(labels) - 1)
        if total <= max_total_w:
            return font
        size -= 2
    return F(kind, size)


def m9a_frame(t):
    img, d = new_frame()
    brand(img, d)
    center_text(d, 92, "One router, five agents", F("sans_bold", 44), TEXT)
    entry = ["Claude Code", "Codex", "OpenCode", "Cursor", "Antigravity"]
    auto = ["Claude Code", "Codex", "OpenCode", "Antigravity"]
    font = fit_font(d, entry, "sans_bold", 26, 940)
    rows = [(220, "Entry skill:", entry, BLUE), (380, "Auto hook:", auto, GREEN)]
    idx = 0
    for (y, label, items, col) in rows:
        d.text((70, y + 10), label, font=F("sans_bold", 28), fill=col)
        x = 320
        for s in items:
            if t >= 0.5 + idx * 0.35:
                w, h = chip(d, x, y, s, font, fg=TEXT, outline=col)
                x += w + 16
            idx += 1
    if t >= 3.8:
        d.text((1210, 316), "Cursor: manual /hey-hi-hello", font=F("sans_bold", 23), fill=AMBER, anchor="rt")
    caption_pill(d, "Cursor manual - no auto hook yet")
    return img


def m9b_frame(t):
    img, d = new_frame()
    brand(img, d)
    center_text(d, 92, "Honest numbers", F("sans_bold", 44), TEXT)
    rows = [
        ("Tuning set", 96, BLUE, "96% - tuned on this"),
        ("Held-out set", 50, AMBER, "50%"),
        ("Field test", 50, GREYBAR, "5 of 10 picked a skill"),
    ]
    for i, (label, val, col, vtext) in enumerate(rows):
        y = 220 + i * 130
        d.text((80, y), label, font=F("sans_bold", 30), fill=TEXT)
        p = ease_out(clamp((t - 0.4 - i * 0.8) / 0.8))
        bw = int(640 * (val / 100) * p)
        d.rounded_rectangle([420, y, 1060, y + 52], radius=12, fill=PANEL, outline=BORDER, width=2)
        if bw > 8:
            d.rounded_rectangle([420, y, 420 + bw, y + 52], radius=12, fill=col)
        d.text((420, y + 62), vtext, font=F("sans", 24), fill=DIM)
    caption_pill(d, "README Status - checked 2026-12-09")
    return img


def m9c_frame(t):
    img, d = new_frame()
    brand(img, d)
    center_text(d, 92, "Why trust it?", F("sans_bold", 44), TEXT)
    badges = [("MIT", GREEN), ("npm provenance", BLUE), ("300+ tests", AMBER), ("no telemetry", GREEN)]
    font = F("sans_bold", 36)
    for i, (s, col) in enumerate(badges):
        if t < 0.4 + i * 0.8:
            continue
        gx, gy = i % 2, i // 2
        x = 170 + gx * 500
        y = 230 + gy * 170
        w, h = chip(d, x, y, s, font, fg=col, outline=col, pad_x=34, pad_y=22)
        # normalize badge widths visually by drawing a fixed box behind wider ones is unnecessary
    center_text(d, 590, "hey-hi-hello - read every line", F("mono", 26), DIM)
    return img


# ---------------- M10: cards ----------------

def card_row(d, x, y, w, h, outline=BORDER):
    d.rounded_rectangle([x, y, x + w, y + h], radius=16, fill=PANEL, outline=outline, width=2)


def m10a_frame(t):
    img, d = new_frame()
    brand(img, d)
    center_text(d, 84, "Same router, new tasks (sample skills)", F("sans_bold", 38), TEXT)
    rows = [
        ("pod keeps crash looping with OOMKilled", "kubernetes-ops"),
        ("slow sql query on a big table needs an index", "sql-optimization"),
        ("write a dockerfile and shrink the image", "docker-deploy"),
    ]
    for i, (prompt, skill) in enumerate(rows):
        p = ease_out(clamp((t - 0.5 - i * 2.0) / 0.6))
        if p <= 0:
            continue
        y = 210 + i * 150
        x = 120 + int((1 - p) * 500)
        card_row(d, x, y, 1040, 104)
        pf = F("sans", 27)
        lines = wrap_lines(d, f'"{prompt}"', pf, 620)
        yy = y + 22
        for ln in lines[:2]:
            d.text((x + 28, yy), ln, font=pf, fill=TEXT)
            yy += 36
        arrow_right(d, x + 660, y + 52)
        d.text((x + 720, y + 36), skill, font=F("mono_bold", 28), fill=GREEN)
    return img


def m10b_frame(t):
    img, d = new_frame()
    brand(img, d)
    center_text(d, 84, "Writing AI agent skills? 3 tips", F("sans_bold", 40), TEXT)
    tips = [
        "Use the words people actually type",
        "Name the task, not the tech",
        "One clear job per skill",
    ]
    for i, s in enumerate(tips):
        p = ease_out(clamp((t - 0.5 - i * 2.0) / 0.6))
        if p <= 0:
            continue
        y = 210 + i * 150
        x = 120 + int((1 - p) * 500)
        card_row(d, x, y, 1040, 104, outline=BLUE)
        d.ellipse([x + 26, y + 24, x + 82, y + 80], fill=BLUE)
        d.text((x + 54, y + 52), str(i + 1), font=F("sans_bold", 34), fill=BG, anchor="mm")
        d.text((x + 110, y + 36), s, font=F("sans_bold", 34), fill=TEXT)
    return img


def m10c_frame(t):
    img, d = new_frame()
    brand(img, d)
    center_text(d, 84, "Next (planned, not shipped)", F("sans_bold", 40), TEXT)
    steps = [
        "local semantic matching for messy prompts",
        "per-project skill profiles",
        "proof your agent loaded the skill",
        "crash-safe vault",
    ]
    for i, s in enumerate(steps):
        p = ease_out(clamp((t - 0.5 - i * 1.8) / 0.6))
        if p <= 0:
            continue
        y = 190 + i * 122
        x = 120 + int((1 - p) * 500)
        card_row(d, x, y, 1040, 92, outline=AMBER)
        d.text((x + 28, y + 28), s, font=F("sans_semi", 30), fill=TEXT)
        chip(d, x + 872, y + 22, "PLANNED", F("sans_bold", 20), fg=AMBER, outline=AMBER, pad_x=14, pad_y=7)
    return img


def m10d_frame(t):
    img, d = new_frame()
    brand(img, d)
    center_text(d, 84, "Help me make it smarter", F("sans_bold", 42), TEXT)
    p = ease_out(clamp(t / 0.6))
    x = 220 + int((1 - p) * 300)
    d.rounded_rectangle([x, 180, x + 840, 560], radius=18, fill=PANEL, outline=BORDER, width=2)
    d.text((x + 34, 208), "New issue - failing prompt", font=F("sans_bold", 30), fill=TEXT)
    d.text((x + 34, 252), "Please include:", font=F("sans", 28), fill=DIM)
    items = ["your prompt", "the skill you expected", "the explain output"]
    for i, s in enumerate(items):
        if t < 1.2 + i * 1.4:
            continue
        y = 320 + i * 72
        d.rectangle([x + 36, y + 4, x + 64, y + 32], outline=GREEN, width=3)
        d.text((x + 84, y), s, font=F("sans_semi", 32), fill=TEXT)
    caption_pill(d, "Redact anything private. Good failures become test cases.")
    return img


# ---------------- M11: Thank-you montage ----------------

def star_points(cx, cy, r_out, r_in, rot=-math.pi / 2):
    pts = []
    for i in range(10):
        r = r_out if i % 2 == 0 else r_in
        a = rot + i * math.pi / 5
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def m11_frame(t):
    img, d = new_frame()
    if t < 2:
        # cut 1: rank terminal snippet
        draw_terminal(img, d, [
            ("$ hey-hi-hello rank \"the pod keeps crash looping...\"", "text"),
            ("Task: the pod keeps crash looping with OOMKilled", "dim"),
            ("  * kubernetes-ops", "green"),
            ("    Matched crash, looping - phrase: crash looping", "dim"),
        ], caption="Describe a task -> get the skill")
    elif t < 4:
        # cut 2: token meter
        brand(img, d)
        center_text(d, 140, "Vault: unused skills out of the prompt", F("sans_bold", 36), TEXT)
        p = clamp((t - 2) / 1.6)
        tok = int(1002 + (39 - 1002) * ease_out(p))
        d.rounded_rectangle([240, 280, 1040, 330], radius=25, fill=PANEL, outline=BORDER, width=2)
        bw = int(800 * clamp(tok / 1100))
        if bw > 8:
            d.rounded_rectangle([240, 280, 240 + bw, 330], radius=25, fill=GREEN)
        center_text(d, 370, f"~{tok:,} tok / turn (estimate)", F("mono_bold", 36), GREEN)
        center_text(d, 440, "Repo sample set, 29 skills", F("sans", 28), DIM)
    elif t < 6:
        draw_terminal(img, d, [
            ("$ hey-hi-hello vault restore --all --yes", "text"),
            ("28 skill(s) restored.", "green"),
            ("Dry run first - reversible - nothing deleted", "dim"),
        ], caption="Undo, exactly")
    else:
        draw_logo(img, W // 2 - 70, 120, 140)
        center_text(d, 300, "Thank you", F("sans_bold", 92), TEXT)
        r = 34 * (1 + 0.18 * math.sin(t * 4))
        d.polygon(star_points(W // 2 + 300, 345, r, r * 0.45), fill=AMBER)
        center_text(d, 440, "github.com/zvirox/hey-hi-hello", F("mono", 34), BLUE)
        center_text(d, 500, "hey-hi-hello - MIT - local-first", F("sans", 28), DIM)
    return img


# ---------------- asset builders ----------------

def build(asset):
    if asset == "M1":
        render_anim("M1-skill-pile", m1_frame, 8, fps=12)
    elif asset == "M2":
        render_anim("M2-token-meter", m2_frame, 10, fps=12)
        render_anim("M2-token-meter-first-half", m2_frame, 5, fps=12)
    elif asset == "M3":
        anim1 = TerminalAnim([(
            'hey-hi-hello rank "the pod keeps crash looping with OOMKilled"',
            [
                ("Task: the pod keeps crash looping with OOMKilled", "dim"),
                ("  * kubernetes-ops", "green"),
                ("    Matched crash, looping; phrase: crash looping", "dim"),
                ("    .../kubernetes-ops/SKILL.md", "dim"),
            ],
            "No skill names to remember. (sample skills)", 2.2)])
        render_anim("M3-rank-demo", anim1.frame, anim1.duration, fps=10)
        anim2 = TerminalAnim([(
            'npx hey-hi-hello rank "fix the flaky test in CI"',
            [
                ("Task: fix the flaky test in CI", "dim"),
                ("  * debugging", "green"),
                ("  * ci-pipelines", "green"),
                ("  * python-testing", "green"),
                ("    (.../debugging/SKILL.md etc.)", "dim"),
            ],
            "No install. Reads skills you already have.", 2.2)])
        render_anim("M3-npx-demo", anim2.frame, anim2.duration, fps=10)
    elif asset == "M4":
        render_anim("M4-launch-hero", m4_frame, 9, fps=12)
        save_png("M4-launch-hero-endframe", m4_frame, 8.95)
    elif asset == "M5":
        render_anim("M5a-shield-privacy", m5a_frame, 7, fps=10)
        save_png("M5a-shield-privacy-endframe", m5a_frame, 6.95)
        render_anim("M5c-failsilent", m5c_frame, 9, fps=10)
        save_png("M5c-failsilent-endframe", m5c_frame, 8.95)
    elif asset == "M6":
        render_anim("M6-auto-mode", m6_frame(False), 9, fps=10)
        save_png("M6-auto-mode-endframe", m6_frame(False), 8.95)
        render_anim("M6-auto-mode-timer", m6_frame(True), 9, fps=10)
    elif asset == "M7":
        steps = [
            ("hey-hi-hello vault move --all --keep hey-hi-hello",
             [("Hey-Hi-Hello - Vault Move (dry run)", "dim"),
              ("would move 28 skill(s)...", "text"),
              ("No changes made. Run again with --yes to apply.", "amber")],
             "dry run first", 1.6),
            ("hey-hi-hello vault move --all --keep hey-hi-hello --yes",
             [("moved ... (28 skills)", "text"),
              ("28 skill(s) moved.", "green")],
             "then move", 1.4),
            ("hey-hi-hello status",
             [("claude  native  1 skills ~39 tok", "text"),
              ("        vault 28 skills ~963 tok", "dim"),
              ("Estimate = characters / 4 (not a tokenizer count)", "amber")],
             "see the estimate", 1.8),
            ("hey-hi-hello vault restore --all --yes",
             [("restored ... (28 skills)", "text"),
              ("28 skill(s) restored.", "green")],
             "undo, exactly", 1.8),
        ]
        terminal_asset("M7-vault-terminal", steps, end_png="M7-vault-terminal-endframe")
    elif asset == "M8":
        status_anim = TerminalAnim([(
            "hey-hi-hello status",
            [("claude  native 29 skills ~1,002 tok", "text"),
             ("claude  native  1 skills   ~39 tok  (after vault)", "green"),
             ("Estimate = name + description characters / 4,", "amber"),
             ("not a tokenizer count", "amber")],
            "Your own before -> after estimate", 2.6)])
        render_anim("M8-status", status_anim.frame, status_anim.duration, fps=10)
        explain_anim = TerminalAnim([(
            "hey-hi-hello explain kubernetes-ops \"the pod keeps crash looping...\"",
            [("skill:    kubernetes-ops (.../kubernetes-ops/SKILL.md)", "text"),
             ("scope: agent    trust: unknown", "dim"),
             ("matched: crash, looping in description", "text"),
             ("decision: selected", "green")],
            "Scope, trust, matched words, decision", 2.6)])
        render_anim("M8-explain", explain_anim.frame, explain_anim.duration, fps=10)
        update_anim = TerminalAnim([(
            "hey-hi-hello update --check",
            [("current   1.0.1", "text"),
             ("latest    1.0.1", "text"),
             ("Already up to date.", "green")],
            "One command to update", 2.6)])
        render_anim("M8-update", update_anim.frame, update_anim.duration, fps=10)
        doctor_anim = TerminalAnim([(
            "hey-hi-hello doctor",
            [("ok    config", "green"),
             ("ok    entry skill version (v1.0.1)", "green"),
             ("warn  hook not installed (optional)", "amber"),
             ("      fix: hey-hi-hello init --hook claude", "dim"),
             ("ok    vault manifest", "green"),
             ("ok    privacy - local-only, no telemetry", "green")],
            "Every warning with its fix command", 2.6)])
        render_anim("M8-doctor", doctor_anim.frame, doctor_anim.duration, fps=10)
    elif asset == "M9":
        render_anim("M9a-five-agents", m9a_frame, 6, fps=10)
        save_png("M9a-five-agents", m9a_frame, 5.95)
        render_anim("M9b-honest-numbers", m9b_frame, 6, fps=10)
        save_png("M9b-honest-numbers", m9b_frame, 5.95)
        render_anim("M9c-trust", m9c_frame, 6, fps=10)
        save_png("M9c-trust", m9c_frame, 5.95)
    elif asset == "M10":
        render_anim("M10a-prompt-to-skill", m10a_frame, 9, fps=10)
        save_png("M10a-prompt-to-skill-card", m10a_frame, 8.95)
        render_anim("M10b-tips", m10b_frame, 9, fps=10)
        save_png("M10b-tips-card", m10b_frame, 8.95)
        render_anim("M10c-roadmap", m10c_frame, 9, fps=10)
        save_png("M10c-roadmap-card", m10c_frame, 8.95)
        render_anim("M10d-ask-failures", m10d_frame, 9, fps=10)
        save_png("M10d-ask-failures-card", m10d_frame, 8.95)
    elif asset == "M11":
        render_anim("M11-thank-you", m11_frame, 10, fps=12)
        save_png("M11-thank-you-endframe", m11_frame, 9.95)
    else:
        raise SystemExit(f"unknown asset {asset}")


ALL = ["M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8", "M9", "M10", "M11"]


def main():
    wanted = [a.upper() for a in sys.argv[1:]] or ALL
    TMPROOT.mkdir(parents=True, exist_ok=True)
    for asset in wanted:
        print(f"== {asset} ==")
        build(asset)
    print("\nDone. Files in", OUT)
    for p in sorted(OUT.iterdir()):
        if p.suffix.lower() in {".mp4", ".gif", ".png"}:
            print(f"  {p.name}  {p.stat().st_size//1024} KB")


if __name__ == "__main__":
    main()
