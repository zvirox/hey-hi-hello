# hey-hi-hello — media kit (M1–M11)

Generated 2026-12-09 from section 2 of the launch plan
(`hey-hi-hello-tweets.md`). All assets are **1280×720**, dark theme
(`#0D1117` background, `#E6EDF3` text, green/blue/amber accents), with the
repo logo (`.github/assets/logo.png`) and on-screen captions. Animated assets
ship as both **MP4 (H.264, preferred for X)** and **GIF**; `*-endframe.png` /
`*-card.png` files are the final-frame stills for reuse (e.g. Tweet 24).

| Asset | Files | Used by |
|---|---|---|
| M1 Skill Pile | `M1-skill-pile.mp4/.gif` (8 s loop) | Tweet 1 |
| M2 Token Meter | `M2-token-meter.mp4/.gif` (10 s), `M2-token-meter-first-half.mp4/.gif` (5 s) | Tweets 2, 9, 11 |
| M3 Terminal demo | `M3-rank-demo.mp4/.gif`, `M3-npx-demo.mp4/.gif` | Tweets 3, 5 |
| M4 Launch hero | `M4-launch-hero.mp4/.gif` (9 s), `M4-launch-hero-endframe.png` | Tweets 4, 24 |
| M5 Shield | `M5a-shield-privacy.mp4/.gif` + endframe, `M5c-failsilent.mp4/.gif` + endframe | Tweets 7, 15 |
| M6 Automatic mode | `M6-auto-mode.mp4/.gif` + endframe, `M6-auto-mode-timer.mp4/.gif` (stopwatch cut) | Tweets 8, 14 |
| M7 Vault terminal | `M7-vault-terminal.mp4/.gif` (14.6 s) + endframe | Tweet 10 |
| M8 Terminal reel | `M8-status`, `M8-explain`, `M8-update`, `M8-doctor` (`.mp4/.gif` each) | Tweets 11, 12, 17, 18 |
| M9 Info cards | `M9a-five-agents`, `M9b-honest-numbers`, `M9c-trust` (`.mp4/.gif/.png` each) | Tweets 13, 16, 19 |
| M10 Cards | `M10a-prompt-to-skill`, `M10b-tips`, `M10c-roadmap`, `M10d-ask-failures` (`.mp4/.gif` + `-card.png` each) | Tweets 20–23 |
| M11 Thank-you | `M11-thank-you.mp4/.gif` (10 s) + endframe | Tweet 25 |

Notes:

- **Real terminal output.** M3/M7/M8 are abridged from real runs of the
  v1.0.1 CLI against the repo's sample skills (`tests/eval/skills`) in a
  throwaway `HOME` on 2026-12-09 — rank picks (`kubernetes-ops`,
  `debugging`/`ci-pipelines`/`python-testing`), vault dry-run/move/restore
  (28 skills), `status` (Claude line ~1,002 → ~39 tok after vault),
  `explain`, `update --check`, `doctor`. Private paths are shortened to
  `.../SKILL.md`. M6 is labelled “Illustration” on screen; its hint text is
  the real `hook` output for the same prompt.
- **M5-b** is not specified in the plan (only M5-a/M5-c are described), so it
  is not included. M10-a uses the tweet's three examples (all verified
  against the sample skills) as the sliding cards.
- **Attached to Buffer (2026-12-09).** This folder was committed and pushed
  to `main` (commit `e46aa73`) so Buffer could fetch the MP4s from their raw
  GitHub URLs (`upload_asset` only accepts public URLs). The M1/M2/M3/M4/M5a/
  M6/M7 videos are attached to scheduled Tweets 1–5 and 7–10 on X
  (@prakxlife); schedules are unchanged. Tweet 6 (poll) has no media by
  design. Original visuals only (repo logo is the project's own); terminal
  clips use the repo's sample skills in a throwaway HOME.

## Regenerating

```sh
python3 -m venv /tmp/opencode/mediakit-venv
/tmp/opencode/mediakit-venv/bin/python -m pip install pillow
/tmp/opencode/mediakit-venv/bin/python generate_media_kit.py          # all
/tmp/opencode/mediakit-venv/bin/python generate_media_kit.py M1 M4    # subset
```

Requires `ffmpeg` on PATH. Fonts: Fira Sans (titles) + Hack (terminal) when
available, with DejaVu fallbacks.
