"""PostToolUse hook: once a pull request is opened, reminds the session to update the mex memory.

CI can't do it: the notes live on the owner's computers, and this repository is public."""

import json
import re
import shutil
import sys

PR_CREATE = re.compile(r"(?:^|&&|\|\||;|\n)\s*(?:rtk\s+)?gh\s+pr\s+create\b")
REMINDER = """The pull request is open. Before you finish, bring the project memory in line with it:
1. `mex check` lists the notes the code has made false: the ones marked "withheld".
2. `mex recall "<topic>"` finds notes about what you changed. Correct a wrong one with `mex edit`
   instead of adding a second one.
3. Save with `mex note` only what the code does not show: a new decision or taste of the owner, or
   a trap you hit. English, one fact, one or two sentences.
If nothing like that changed, save nothing. Copy nothing from the memory into the pull request:
the repository is public."""


def main() -> None:
    command = json.load(sys.stdin).get("tool_input", {}).get("command", "")
    if PR_CREATE.search(command) and shutil.which("mex"):
        output = {"hookEventName": "PostToolUse", "additionalContext": REMINDER}
        print(json.dumps({"hookSpecificOutput": output}))


if __name__ == "__main__":
    main()
