"""Sprite queue: run comfyui-sprites jobs dropped into a folder, so an assistant
with file access (but no screen or terminal) can drive ComfyUI.

Install: copy this folder into the custom_nodes folder ComfyUI actually loads (on Comfy
Desktop that is the install's own .../ComfyUI-Installs/ComfyUI/ComfyUI/custom_nodes, not
Documents/ComfyUI/custom_nodes) and restart ComfyUI.

It watches sprite-tools/queue/ (sprite-tools sits next to ComfyUI's output folder;
override with SPRITE_TOOLS_DIR / SPRITE_QUEUE_DIR) for
*.job.json files like:

    {"cmd": "generate", "cwd": "rotline", "bible": "rotline-bible.json",
     "requests": "requests-enemies.csv", "workflow": "moss-sprite_api.json",
     "batch": 1, "out": "raw", "only": ["enm_brute_walk"], "repeat": 2}

    {"cmd": "status"}            {"cmd": "check"}

Each job runs comfy.py (from sprite-tools/) with the server's own URL. The job file is
renamed to .running, then the result is written to <name>.result.json (exit code and
log) and the job file to .done or .failed.

Safety: only the commands above run, with arguments built from a fixed set of fields;
every path must stay inside sprite-tools/. Nothing else is executed.
"""
import json
import os
import subprocess
import sys
import threading
import time

NODE_CLASS_MAPPINGS = {}
NODE_DISPLAY_NAME_MAPPINGS = {}

POLL_SECONDS = 2
ALLOWED = {"generate", "status", "check"}


def _tools_dir():
    """sprite-tools/ next to ComfyUI's output folder (Documents/ComfyUI on Comfy Desktop),
    else next to custom_nodes/. SPRITE_TOOLS_DIR overrides both."""
    if os.environ.get("SPRITE_TOOLS_DIR"):
        return os.environ["SPRITE_TOOLS_DIR"]
    candidates = []
    try:
        import folder_paths
        candidates.append(os.path.join(os.path.dirname(folder_paths.get_output_directory()), "sprite-tools"))
    except Exception:
        pass
    candidates.append(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "sprite-tools"))
    for c in candidates:
        if os.path.isdir(c):
            return c
    return candidates[0]


def _server_url():
    try:
        from comfy.cli_args import args
        host = args.listen if args.listen not in (None, "", "0.0.0.0", "::") else "127.0.0.1"
        return f"http://{host.split(',')[0]}:{args.port}"
    except Exception:
        return os.environ.get("COMFY_URL", "http://127.0.0.1:8188")


def _inside(root, rel):
    if rel is None:
        return None
    if not isinstance(rel, str) or rel.startswith(("/", "\\")) or ":" in rel:
        raise ValueError(f"path must be relative to sprite-tools: {rel!r}")
    full = os.path.realpath(os.path.join(root, rel))
    if os.path.commonpath([full, os.path.realpath(root)]) != os.path.realpath(root):
        raise ValueError(f"path leaves sprite-tools: {rel!r}")
    return full


def _build_command(job, tools, url):
    cmd = job.get("cmd")
    if cmd not in ALLOWED:
        raise ValueError(f"unknown cmd {cmd!r}; allowed: {sorted(ALLOWED)}")
    script = os.path.join(tools, "comfy.py")
    if not os.path.exists(script):
        raise ValueError("comfy.py is missing from sprite-tools/")
    argv = [sys.executable, script, "--url", url, cmd]
    cwd = _inside(tools, job.get("cwd", "."))
    if cmd == "check" and job.get("bible"):
        argv += ["--bible", _inside(cwd, job["bible"])]
    if cmd == "generate":
        for key in ("bible", "requests", "workflow", "out"):
            if job.get(key):
                argv += [f"--{key}", _inside(cwd, job[key])]
        if job.get("batch"):
            argv += ["--batch", str(int(job["batch"]))]
        if job.get("only"):
            argv += ["--only", *[str(x) for x in job["only"]]]
        argv += ["--timeout", str(int(job.get("timeout", 3600)))]
    return argv, cwd, max(1, min(int(job.get("repeat", 1)), 20))


def _run(path, tools, url):
    name = os.path.basename(path)[: -len(".job.json")]
    running = path[: -len(".job.json")] + ".running"
    os.replace(path, running)
    started = time.time()
    result = {"job": name, "started": started, "url": url, "runs": []}
    ok = True
    try:
        with open(running, encoding="utf-8") as f:
            job = json.load(f)
        argv, cwd, repeat = _build_command(job, tools, url)
        for _ in range(repeat):
            p = subprocess.run(argv, cwd=cwd, capture_output=True, text=True,
                               encoding="utf-8", errors="replace")
            result["runs"].append({"exit": p.returncode, "log": (p.stdout + p.stderr)[-20000:]})
            if p.returncode:
                ok = False
                break
    except Exception as e:  # bad job file: report, never crash ComfyUI
        ok = False
        result["error"] = str(e)
    result["seconds"] = round(time.time() - started, 1)
    result["ok"] = ok
    base = running[: -len(".running")]
    with open(base + ".result.json", "w", encoding="utf-8") as f:
        json.dump(result, f, indent=1)
    os.replace(running, base + (".done" if ok else ".failed"))


def _loop():
    tools = _tools_dir()
    queue = os.environ.get("SPRITE_QUEUE_DIR") or os.path.join(tools, "queue")
    os.makedirs(queue, exist_ok=True)
    time.sleep(5)  # let the server finish starting
    url = _server_url()
    print(f"[sprite_queue] watching {queue} (server {url})")
    while True:
        try:
            with open(os.path.join(queue, "_watcher.json"), "w", encoding="utf-8") as f:
                json.dump({"alive": time.time(), "pid": os.getpid(), "url": url,
                           "queue": queue, "tools": tools}, f)
            for entry in sorted(os.listdir(queue)):
                if entry.endswith(".job.json"):
                    _run(os.path.join(queue, entry), tools, url)
        except Exception as e:
            print(f"[sprite_queue] {e}")
        time.sleep(POLL_SECONDS)


if not os.environ.get("SPRITE_QUEUE_DISABLE"):
    threading.Thread(target=_loop, name="sprite_queue", daemon=True).start()
