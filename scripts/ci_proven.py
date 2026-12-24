"""Which parts of a commit on main a pull request's green CI has already checked (.github/workflows/ci.yml, the job `changes`).

Usage: python scripts/ci_parts.py … | python scripts/ci_proven.py <tree>
Reads `bot=true|false` and `game=true|false` and prints them again, with `proven` for a part that needs no second check: every job
of it has passed in one CI run of a pull request on exactly these files. That run leaves the hash of the files it tested, the
merge with main and not the branch alone, as the name of an artifact (`tested-tree-<tree>`). Any doubt, a part the pull request
skipped, a failed request: the answer stays as it was and the part is checked.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from collections.abc import Callable, Iterable
from typing import Any

Api = Callable[[str], Any]

# the jobs of each part, by its value; a part that did not change still has the bot's tests that read the game's build
BOT = {"python-lint", "python", "python-coverage"}
CONTRACT = {"python-game"}
GAME = {"game", "game-bot"}


def github(path: str) -> Any:
    done = subprocess.run(["gh", "api", path], capture_output=True, text=True, check=True)
    return json.loads(done.stdout)


def passed(jobs: Iterable[dict[str, Any]]) -> set[str]:
    """The jobs that ran and were green, a matrix as one: `game-bot` only when each of its machines was."""
    seen: dict[str, bool] = {}
    for job in jobs:
        name = job["name"].split(" (")[0]
        seen[name] = seen.get(name, True) and job["conclusion"] == "success"
    return {name for name, green in seen.items() if green}


def green_runs(repo: str, tree: str, api: Api) -> Iterable[set[str]]:
    """What passed in each green CI run of a pull request that tested exactly this tree."""
    found = api(f"repos/{repo}/actions/artifacts?name=tested-tree-{tree}&per_page=20")
    for artifact in found["artifacts"]:
        made_by = artifact["workflow_run"]
        # a stranger's fork vouches for nothing
        if made_by["head_repository_id"] != made_by["repository_id"]:
            continue
        run = api(f"repos/{repo}/actions/runs/{made_by['id']}")
        # a run green only after a repeat is no proof: main is then the second look at what fails now and then
        kind = (run["event"], run["path"], run["conclusion"], run["run_attempt"])
        if kind != ("pull_request", ".github/workflows/ci.yml", "success", 1):
            continue
        listed = api(f"repos/{repo}/actions/runs/{run['id']}/jobs?filter=latest&per_page=100")
        if listed["total_count"] == len(listed["jobs"]):
            print(f"the same files were tested in {run['html_url']}", file=sys.stderr)
            yield passed(listed["jobs"])


def proven(parts: dict[str, str], runs: Iterable[set[str]]) -> dict[str, str]:
    answer = dict(parts)
    for green in runs:
        if green >= BOT or (parts["bot"] == "false" and green >= CONTRACT):
            answer["bot"] = "proven"
        if parts["game"] == "true" and green >= GAME:
            answer["game"] = "proven"
    return answer


def main(tree: str, listed: str, repo: str, api: Api = github) -> None:
    parts = dict(line.split("=", 1) for line in listed.split())
    try:
        answer = proven(parts, green_runs(repo, tree, api))
    except (subprocess.CalledProcessError, OSError, ValueError, KeyError, TypeError) as error:
        print(f"nothing is taken as tested: {error!r}", file=sys.stderr)
        answer = parts
    for part, value in answer.items():
        print(f"{part}={value}")


if __name__ == "__main__":
    main(sys.argv[1], sys.stdin.read(), os.environ["GITHUB_REPOSITORY"])
