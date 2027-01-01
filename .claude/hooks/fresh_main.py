"""SessionStart hook: keeps local `main` fresh and warns when a checkout or worktree starts behind `origin/main`.

Worktrees created from a stale local `main` run an outdated game demo and open PRs on old code.
Fails open (exits 0 silently) if offline or outside a git checkout."""

from __future__ import annotations

import json
import subprocess
import sys

FETCH_TIMEOUT_S = 10


def _git(
    cwd: str | None, *args: str, timeout: int = FETCH_TIMEOUT_S
) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", *args],
        capture_output=True,
        text=True,
        cwd=cwd,
        timeout=timeout,
    )


def notice(cwd: str | None) -> str | None:
    """Fetch `origin/main`, fast-forward local `main` when safe, and return a warning if HEAD is behind."""
    try:
        branch_res = _git(cwd, "branch", "--show-current")
        if branch_res.returncode != 0:
            return None
        branch = branch_res.stdout.strip()
        fetch_args = (
            ("fetch", "-q", "origin", "main")
            if branch == "main"
            else ("fetch", "-q", "origin", "main:main")
        )
        fetch_res = _git(cwd, *fetch_args)
        if fetch_res.returncode != 0 and branch != "main":
            # Fallback if local `main` cannot fast-forward; still refresh `origin/main`.
            fetch_res = _git(cwd, "fetch", "-q", "origin", "main")
        if fetch_res.returncode != 0:
            return None
        behind_res = _git(cwd, "rev-list", "--count", "HEAD..origin/main")
        if behind_res.returncode != 0:
            return None
        behind = int(behind_res.stdout.strip() or "0")
        if behind <= 0:
            return None
        head_sha = _git(cwd, "rev-parse", "--short", "HEAD").stdout.strip()
        origin_sha = _git(cwd, "rev-parse", "--short", "origin/main").stdout.strip()
    except (OSError, ValueError, subprocess.SubprocessError):
        return None

    return (
        f"This checkout is {behind} commit(s) behind origin/main "
        f"(HEAD {head_sha}, origin/main {origin_sha}). "
        "Before editing or running the game demo, update to origin/main "
        "(start a branch from origin/main or rebase/merge origin/main)."
    )


def main() -> None:
    raw = sys.stdin.buffer.read()
    event = json.loads(raw) if raw.strip() else {}
    text = notice(event.get("cwd"))
    if text:
        output = {"hookEventName": "SessionStart", "additionalContext": text}
        print(json.dumps({"hookSpecificOutput": output}))


if __name__ == "__main__":
    main()
