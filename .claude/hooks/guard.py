"""PreToolUse hook: keeps agents on the branch → PR → green CI → deploy script path (AGENTS.md)."""

import json
import re
import subprocess
import sys

# The server's address is not in the repository (git config littlebows.host), so ssh, scp or rsync
# to any IP address, to root@ or to that setting counts as the server.
REMOTE = re.compile(r"(?<!\.)\b(ssh|scp|rsync)\b")
SERVER = re.compile(r"\b\d{1,3}(\.\d{1,3}){3}\b|\broot@|littlebows\.host|SHOPBOT_HOST")
PROTECTED = ("main", "master")
# The folder the command runs in, from the hook event. The hook itself is started from the main
# checkout, so without this it would read that checkout's branch, not the worktree's.
RUN_IN: list[str | None] = [None]
# Over ssh to the server: anything that changes files or the service. Reading stays allowed.
SERVER_WRITES = re.compile(
    r"\btar\s+\S*x|\bsed\s+-i|\btee\b|(?<![-\w])(cp|mv|rm|ln|chown|chmod|truncate)\s"
    r"|\bsystemctl\s+(restart|stop|start|reload|edit|disable|daemon-reload)"
    r"|\buv\s+(sync|pip|add|remove)|\bpip\d?\s+install|\balembic\s+(upgrade|downgrade|stamp)"
    r"|\s>{1,2}\s*(?!/dev/null)[\w/.$~]"
)
COMMIT = re.compile(r"^git(\s+-[cC]\s+\S+)*\s+commit\b")
# What may stand before a command: «if …; then gh pr merge 7; fi», «timeout 40 gh pr merge 7»
SHELL_WORDS = re.compile(
    r"^(?:(?:if|then|else|elif|while|until|do|time|!|\{|\(|rtk"
    r"|timeout(?:\s+(?:-\S+|\d\S*))+)\s+|\()+"
)
# Not "cancel": a job stopped by its time limit checked nothing, and `gh pr checks` still exits 0
GREEN = {"pass", "skipping"}


def git(*args: str) -> str:
    run = subprocess.run(["git", *args], capture_output=True, text=True, cwd=RUN_IN[0])
    return run.stdout.strip()


def blocked(command: str) -> str | None:
    # The remote command after ssh has its own && and ;, so the server is checked as a whole.
    if (
        REMOTE.search(command)
        and SERVER.search(command)
        and (re.search(r"\b(scp|rsync)\b", command) or SERVER_WRITES.search(command))
    ):
        return (
            "Changing the server by hand is not allowed. Merge to main and run "
            "bash scripts/deploy.sh. Reading logs over ssh is fine."
        )
    for part in re.split(r"&&|\|\||;|\n", command):
        part = SHELL_WORDS.sub("", part.strip()).rstrip(")")
        if reason := check_part(part):
            return reason
    return None


def merge_target(words: list[str]) -> list[str]:
    """What `gh pr checks` needs to look at the same pull request `gh pr merge` is about: its
    number (or none, for the branch) and the repository, when the merge names one."""
    pr, repo, skip = "", "", False
    for i, word in enumerate(words[3:], 3):
        if skip:
            skip = False
        elif word in ("--repo", "-R"):
            repo = words[i + 1] if i + 1 < len(words) else ""
            skip = True
        elif word.startswith("--repo="):
            repo = word.removeprefix("--repo=")
        elif not word.startswith("-") and not pr:
            pr = word
    return [*([pr] if pr else []), *(["--repo", repo] if repo else [])]


def green(target: list[str]) -> bool:
    """Whether every check of the pull request passed or was not needed; no answer is a no."""
    run = subprocess.run(
        ["gh", "pr", "checks", *target, "--json", "bucket"],
        capture_output=True,
        text=True,
        cwd=RUN_IN[0],
    )
    try:
        found = {check["bucket"] for check in json.loads(run.stdout)}
    except ValueError:
        return False
    return bool(found) and found <= GREEN


def check_part(part: str) -> str | None:
    words = part.split()
    if COMMIT.match(part) and git("branch", "--show-current") in PROTECTED:
        return "You are on main. Create a branch first: git switch -c fix/<name> origin/main"
    if part.startswith("git push"):
        targets = [w.split(":")[-1].removeprefix("refs/heads/").lstrip("+") for w in words[2:]]
        if any(t in PROTECTED for t in targets) or (
            len([w for w in words[2:] if not w.startswith("-")]) < 2
            and git("branch", "--show-current") in PROTECTED
        ):
            return "Pushing to main is not allowed. Push your branch and open a pull request."
    if part.startswith("gh pr merge"):
        if "--admin" in words:
            return "gh pr merge --admin skips the checks. Wait for green CI."
        if not green(merge_target(words)):
            return (
                "CI is not green for this pull request (gh pr checks): a check failed, was "
                "cancelled or is not done, or the command does not name the number itself."
            )
    return None


def main() -> None:
    # Bytes: json takes them as UTF-8, while Python on a Russian Windows reads stdin as cp1251
    event = json.load(sys.stdin.buffer)
    RUN_IN[0] = event.get("cwd")
    command = event.get("tool_input", {}).get("command", "")
    if reason := blocked(command):
        print(f"Blocked by .claude/hooks/guard.py: {reason}", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
