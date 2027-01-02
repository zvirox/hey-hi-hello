"""Opt-in Linux startup probe. Requires a local extracted Grok Build AppRun.
Use a private Xvfb session as shown in docs/ACTIVATION.md. No login required.
"""

import ctypes
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import time


CLI = Path(__file__).resolve().parents[2] / "dist/cli.js"
ID = "quasar-photometry"
DATA = b"---\nname: quasar-photometry\ndescription: Synthetic photometry reference\n---\nTest\n"


def observe(app, home, project, env, stage, files):
    # Watch the three synthetic inodes only. Node fs.watch cannot report reads.
    libc = ctypes.CDLL(None, use_errno=True)
    fd = libc.inotify_init1(os.O_NONBLOCK | os.O_CLOEXEC)
    if fd < 0:
        raise OSError(ctypes.get_errno(), "inotify_init1")
    try:
        watches = {}
        for key, file in files.items():
            wd = libc.inotify_add_watch(fd, bytes(file), 1)  # IN_ACCESS
            if wd < 0:
                raise OSError(ctypes.get_errno(), "inotify_add_watch", file)
            watches[wd] = key
        command = [
            str(app),
            f"--user-data-dir={home / stage}",
            f"--extensions-dir={home / 'extensions'}",
            "--disable-updates",
            "--disable-telemetry",
            "--disable-gpu",
            "--force-renderer-accessibility",
            "--new-window",
            str(project),
        ]
        with (home / f"{stage}.log").open("wb") as log:
            proc = subprocess.Popen(
                command, cwd=project, env=env, start_new_session=True,
                stdout=log, stderr=subprocess.STDOUT,
            )
            try:
                time.sleep(16)
                if proc.poll() is not None:
                    raise RuntimeError(f"Grok Build stopped during {stage} ({proc.returncode})")
            finally:
                if proc.poll() is None:
                    os.killpg(proc.pid, signal.SIGTERM)
                    try:
                        proc.wait(timeout=6)
                    except subprocess.TimeoutExpired:
                        os.killpg(proc.pid, signal.SIGKILL)
                        proc.wait()
        seen = set()
        while True:
            try:
                events = os.read(fd, 65536)
            except BlockingIOError:
                break
            # A file watch never includes a child name, so each record is 16 bytes.
            for pos in range(0, len(events), 16):
                wd = int.from_bytes(events[pos:pos + 4], sys.byteorder, signed=True)
                seen.add(watches[wd])
        print(stage, sorted(seen), flush=True)
        return seen
    finally:
        os.close(fd)


def probe(app, home):
    project = home / "project"
    project.mkdir()
    (home / "run").mkdir(mode=0o700)
    env = {k: os.environ[k] for k in ("DISPLAY", "XAUTHORITY", "DBUS_SESSION_BUS_ADDRESS")}
    env.update(
        HOME=str(home), USERPROFILE=str(home), PATH="/usr/bin:/bin", LANG="C.UTF-8",
        XDG_RUNTIME_DIR=str(home / "run"), XDG_CONFIG_HOME=str(home / ".config"),
        XDG_CACHE_HOME=str(home / ".cache"), XDG_DATA_HOME=str(home / ".local/share"),
    )
    node = shutil.which("node")
    if not node or not CLI.is_file():
        raise RuntimeError("Install Node and run npm run build first")

    def cli(*args):
        return json.loads(subprocess.check_output(
            [node, CLI, *args, "--json"], cwd=project, env=env, timeout=30,
        ))

    cli("init", "--agents", "cursor")
    source = home / ".cursor/skills" / ID / "SKILL.md"
    moved = home / ".hey-hi-hello/vault/cursor" / ID / "SKILL.md"
    control = home / ".cursor/off-path/control/SKILL.md"
    for file in (source, control):
        file.parent.mkdir(parents=True)
        file.write_bytes(DATA)

    def check(stage, fixture, expected):
        files = {"entry": home / ".cursor/skills/hey-hi-hello/SKILL.md",
                 "fixture": fixture, "control": control}
        if observe(app, home, project, env, stage, files) != expected:
            raise RuntimeError(f"Unexpected reads during {stage}")

    check("before", source, {"entry", "fixture"})
    if cli("vault", "move", ID, "--yes")["changed"] != 1:
        raise RuntimeError("Move failed")
    try:
        if moved.read_bytes() != DATA or source.exists():
            raise RuntimeError("Unexpected vault contents")
        check("vaulted", moved, {"entry"})
    finally:
        if cli("vault", "restore", ID, "--yes")["changed"] != 1:
            raise RuntimeError("Restore failed")
    if source.read_bytes() != DATA or moved.exists():
        raise RuntimeError("Unexpected restored contents")
    check("restored", source, {"entry", "fixture"})


if __name__ == "__main__":
    if sys.platform != "linux" or len(sys.argv) != 2:
        sys.exit("Expected Linux and the path to the extracted AppRun")
    with tempfile.TemporaryDirectory(prefix="hhh-grok-") as directory:
        probe(Path(sys.argv[1]).resolve(strict=True), Path(directory).resolve())
