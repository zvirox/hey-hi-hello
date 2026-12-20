# hey-hi-hello — awareness pack (A01–A15)

Generated 2026-12-20 from the awareness campaign copy in
`~/Downloads/awareness.md` (50 posts: 25 X, 10 Facebook, 15 LinkedIn).
15 standalone, original visuals — 8 PNG stills, 4 SVG diagrams, 2 animated
MP4+GIF clips and 1 vertical explainer video — in square (1080×1080),
portrait (1080×1350) and story (1080×1920) formats.

All numbers on screen come from the repo's measured runs; no invented stats
or fake "99% savings" claims. Only repo-owned artwork (the logo in
`.github/assets/logo.png`) is used.

| Asset | Files | Size | Built from | What it shows |
|---|---|---|---|---|
| **A01** Hero | `A01-square-hero-442-skills.png` | 1080×1080 PNG | X-01, X-13, LI-01 | "442 skills installed. 3 that matter." + real `rank` output (3 selected of 442 indexed, offline) and `npx hey-hi-hello rank` one-liner |
| **A02** Token tax | `A02-story-token-tax.png` | 1080×1920 PNG | X-02, X-07, LI-02 | Per-turn token tax: 28,567 → 156 (−99.5%) on a 442-skill Linux inventory; 439 vaulted / 442 routable / 0 deleted |
| **A03** Skill amnesia | `A03-square-skill-amnesia.png` | 1080×1080 PNG | X-13, LI-01 | "Install 40. Remember 3. Pay for 37." skill-tile grid, `npm install -g hey-hi-hello` |
| **A04** Skill Vault | `A04-portrait-vault.png` | 1080×1350 PNG | X-06, FB-02, LI-08 | "Move 439 out. Keep all 442 routable." 3-step flow: preview (`vault move --all`, dry run) → move (SHA-256 manifest) → restore (`vault restore --all --yes`); 439 moved · 442 discoverable · 0 lost |
| **A05** Five agents | `A05-square-five-agents.png` | 1080×1080 PNG | X-05, X-18, LI-05 | "Five agents. One local router." hub diagram — Claude Code, Codex, OpenCode, Antigravity, Cursor around the local router with each mechanism |
| **A06** Local-first | `A06-story-local-first.png` | 1080×1920 PNG | X-08, FB-04, LI-03 | "0 accounts. 0 API keys. 0 background calls." + 5 trust bullets (read-only scans, no script execution, SHA-hashed prompt dedupe, dry-run vault + manifest, HOL Guard reviewed) |
| **A07** Honest numbers | `A07-square-honest-numbers.png` | 1080×1080 PNG | X-16, FB-08, LI-06 | "We don't sell 99% savings." Both real before/after pairs (442 skills: 28,567 → 156; 1,490 skills / 5 agents: 184,559 → 195) and `docs/VERIFICATION.md` caveat |
| **A08** Quickstart | `A08-portrait-quickstart.png` | 1080×1350 PNG | X-03, FB-06 | "Zero to routed in 3 commands" — `npm install -g hey-hi-hello`, `hey-hi-hello init --yes`, `hey-hi-hello status`; zero-install `npx` path |
| **A09** Architecture | `A09-square-architecture.svg` | 1080×1080 SVG | LI-07, LI-02 | Prompt → route → deliver: root resolution (Project / Agent / Global / Shared / Vault), local BM25 ranking + ~129 ms warm pill, delivery of only the top matches |
| **A10** Scale proof | `A10-story-scale-proof.svg` | 1080×1920 SVG | X-24, FB-07, LI-10 | 1,490 skills / 195 tokens; before/after bars on one linear scale (after bar honestly 8 px); 1,485 vaulted · 5 kept native; 129 ms warm rank, 280 CI tests |
| **A11** Compatibility | `A11-square-compatibility.svg` | 1080×1080 SVG | X-05, X-18, LI-05 | Agent → setup command → mechanism table for all five agents; Cursor marked as entry-skill path since `beforeSubmitPrompt` can't inject context yet |
| **A12** CLI cheat sheet | `A12-portrait-cheatsheet.svg` | 1080×1350 SVG | X-09, X-14, X-15, FB-05, LI-09 | 8 core commands (`rank`, `status`, `vault move --all`, `vault restore --all --yes`, `explain`, `scan`, `doctor`, `init --yes`) with one-line descriptions |
| **A13** Routing motion | `A13-square-routing-motion.mp4` + `.gif` | 1080×1080 MP4 (8 s, 30 fps, H.264, 242 KB) · 720×720 GIF (12 fps, 96 frames, 663 KB) | X-03, X-05, LI-07 | Animated `rank "review my docker and kubernetes deploy"`: prompt types, 28 candidates scan, 3 selected (`docker-deploy`, `kubernetes-ops`, `code-review`), "Only the few that fit." end card |
| **A14** Token meter motion | `A14-story-token-meter.mp4` + `.gif` | 1080×1920 MP4 (8 s, 30 fps, H.264, 345 KB) · 720×1280 GIF (12 fps, 96 frames, 906 KB) | X-02, X-07, LI-02, FB-02 | Animated counter and bar from 28,567 down to 156, three routable skill chips, "Measure yours." end card with `hey-hi-hello status` |
| **A15** Explainer video | `A15-story-explainer.mp4` | 1080×1920 MP4 (24 s, 24 fps, H.264 + AAC audio, 1.3 MB) | Campaign overview (X-01, X-24, LI-01, LI-10) | 5 crossfaded scenes with on-screen copy as captions and a quiet A-minor pad + scene ticks: skill hoarding → per-turn tax → local routing → reversible vault → get started |

## Design system

- Background `#090C11` / `#0D1117`; panels `#11161D` / `#161C24`; border `#262D37`;
  text `#E6EDF3`; dim `#8B949E`; accents: teal `#2DD4BF`, green `#3FB950`,
  blue `#58A6FF`, amber `#F0B429`, red `#F85149`.
- Type: **Noto Sans** Regular/Medium/Bold for display; **Hack** Regular/Bold
  for code/terminal copy.
- Logo: `.github/assets/logo.png` is cropped to its artwork bounding box,
  flattened onto white and placed in a rounded white tile (and embedded as a
  cropped PNG data URI in SVGs, so the SVGs are fully self-contained).
- Hand-drawn check marks are drawn as vectors, not font glyphs.
- SVGs are authored directly in the generator (no external raster assets
  besides the embedded logo) and use `Noto Sans` / `Hack` with fallbacks.
- Motion clips are rendered frame-by-frame with Pillow and encoded with
  ffmpeg (`libx264`, `yuv420p`, `+faststart`); GIFs are 720 px wide at 12 fps.

## Regenerating

```sh
python3 -m venv /tmp/opencode/mediakit-venv
/tmp/opencode/mediakit-venv/bin/python -m pip install pillow

cd marketing-assets
/tmp/opencode/mediakit-venv/bin/python generate_awareness_assets.py           # all A01–A15
/tmp/opencode/mediakit-venv/bin/python generate_awareness_assets.py A10 A15   # subset
```

Requires `ffmpeg`/`ffprobe` on PATH, Noto Sans in `/usr/share/fonts/noto/`
and Hack in `/usr/share/fonts/TTF/`. `rsvg-convert` is only needed if you
want PNG previews of the SVGs:

```sh
rsvg-convert -o /tmp/opencode/awareness-preview/A09.png \
  awareness-2026-12/A09-square-architecture.svg
```

## Using these assets in scheduled posts

Public raw URLs (once committed and pushed to `main`) follow:

```text
https://raw.githubusercontent.com/zvirox/hey-hi-hello/main/marketing-assets/awareness-2026-12/<file>
```

Buffer accepts these URLs for media upload; X/Twitter posts go through
Buffer (or Typefully when its quota allows), never Zoho. Zoho posts (Facebook,
and LinkedIn copies) stay text-only because Zoho's media upload silently
no-ops — attach the matching asset manually in the Zoho UI after publishing.
Source copy and suggested pairings live in `~/Downloads/awareness.md`.
