#!/usr/bin/env python3
"""Recreate fresh Entire histories, with side effects confined to a new temporary tree."""
import hashlib
import json
import os
from pathlib import Path
import shutil
from subprocess import run
import sys
import tempfile

source = Path(__file__).resolve().parents[1]
if len(sys.argv) != 2:
    raise SystemExit("Pass an installed Entire 0.14.1 executable path")
binary = Path(sys.argv[1]).resolve(strict=True)
lab = Path(tempfile.mkdtemp(prefix="policy-history-"))
print("New isolated capture directory", lab, flush=True)
tools = lab / "bin"
tools.mkdir()
(tools / "entire").symlink_to(binary)
for name in ("entire-agent-policy-clerk", "policy-clerk"):
    shutil.copyfile(source / "recorder" / name, tools / name)
    (tools / name).chmod(0o700)
for case in ("ride", "posters", "league"):
    repo = lab / case / "repository"
    output = lab / "artifacts" / case
    home = lab / case / "home"
    for path in (repo, output, home):
        path.mkdir(parents=True)
    env = dict(HOME=str(home), PATH=str(tools)+":/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin",
               GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL="/dev/null", GIT_TERMINAL_PROMPT="0",
               GIT_ALLOW_PROTOCOL="file", ENTIRE_TELEMETRY_OPTOUT="1", ENTIRE_NO_UPDATE_CHECK="1",
               HTTP_PROXY="http://127.0.0.1:1", HTTPS_PROXY="http://127.0.0.1:1", NO_COLOR="1")

    def cmd(*args, data=None):
        return run(args, cwd=repo, env=env, input=data, capture_output=True, check=True).stdout

    def git(*args):
        return cmd("git", *args).decode().strip()

    git("init", "-b", "main", "--template=")
    git("config", "user.name", "Demo Builder")
    git("config", "user.email", "demo@example.invalid")
    (repo / ".gitignore").write_text(".policy-clerk/\n.entire/\n")
    git("add", ".gitignore")
    git("commit", "-m", "Start isolated " + case + " history")
    if b"Entire CLI 0.14.1" not in cmd("entire", "version"):
        raise SystemExit("Expected Entire 0.14.1")
    cmd("entire", "enable", "--agent", "policy-clerk", "--agent-help-skill=false",
        "--telemetry=false", "--skip-push-sessions", "--checkpoint-backend", "refs",
        "--local", "--import-history=false")
    cmd("policy-clerk", data=(source / "policies" / (case + ".md")).read_bytes())
    git("add", "decisions/business-rule.md")
    git("commit", "-m", "Record the " + case + " policy and its rationale")
    commit = git("rev-parse", "HEAD")
    checkpoint = git("log", "-1", "--format=%(trailers:key=Entire-Checkpoint,valueonly)")
    ref = git("for-each-ref", "--format=%(refname)", "refs/entire/checkpoints/")
    if not checkpoint or not ref.endswith("/" + checkpoint):
        raise SystemExit("Missing checkpoint trailer or ref")
    shutil.copytree(source / "baseline" / case, repo / "src")
    git("add", "src")
    git("commit", "-m", "Import " + case + " service after migration")
    git("bundle", "create", str(output / "history.bundle"), "refs/heads/main", ref)
    git("bundle", "verify", str(output / "history.bundle"))
    export = cmd("entire", "checkpoint", "explain", "--commit", commit, "--json")
    transcript = cmd("entire", "checkpoint", "explain", "--commit", commit, "--transcript")
    original, = (repo / ".policy-clerk").glob("*.jsonl")
    if transcript != original.read_bytes():
        raise SystemExit("Readback differs from native transcript")
    (output / "entire.json").write_bytes(export)
    (output / "transcript.jsonl").write_bytes(transcript)
    meta = dict(commit=commit, checkpoint=checkpoint, ref=ref, checkpointCommit=git("rev-parse", ref),
                editCommit=git("rev-parse", "HEAD"),
                bundleSha256=hashlib.sha256((output / "history.bundle").read_bytes()).hexdigest(),
                transcriptSha256=hashlib.sha256(transcript).hexdigest())
    (output / "proof.json").write_text(json.dumps(meta, indent=2) + "\n")
    print(case, checkpoint, commit, flush=True)
