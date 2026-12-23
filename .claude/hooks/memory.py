"""PostToolUse and PostToolUseFailure hook: reminds the session to update the mex memory when a
pull request opens and at what follows it: another push, the merge, the deploy.

CI can't do it: the notes live on the owner's computers, and this repository is public."""

import json
import re
import shutil
import sys

# What may stand before a command: «if …; then timeout 40 gh pr merge 7; fi»
SHELL_WORDS = r"(?:(?:if|then|else|do|!|\{|\(|rtk|timeout(?:\s+(?:-\S+|\d\S*))+)\s+|\()*"
PR_CREATE = re.compile(SHELL_WORDS + r"gh\s+pr\s+create\b")
PUSH = re.compile(SHELL_WORDS + r"git(?:\s+-[cC]\s+\S+)*\s+push\b")
MERGE_OR_DEPLOY = re.compile(
    SHELL_WORDS + r"(?:gh\s+pr\s+merge\b|bash\s+(?!-)\S*scripts/deploy\.sh\b)"
)
REMINDER = """The pull request is open. Before you finish, bring the project memory in line with it:
1. `mex check` lists the notes the code has made false: the ones marked "withheld".
2. `mex recall "<topic>"` finds notes about what you changed. Correct a wrong one with `mex edit`
   instead of adding a second one.
3. Save with `mex note` only what the code does not show: a new decision or taste of the owner, or
   a trap you hit. English, one fact, one or two sentences.
If nothing like that changed, save nothing. Copy nothing from the memory into the pull request:
the repository is public."""
LATER = """A push, a merge or a deploy often shows what nobody knew when the pull request opened:
a red check, a conflict, a remark of the owner, a deploy that broke. When it is over and it taught
something the code does not show, `mex recall "<topic>"`, then `mex edit` the note that is now
wrong or `mex note` one fact in English. If it went as planned, save nothing."""


def reminder(command: str, failed: bool) -> str | None:
    parts = [part.strip() for part in re.split(r"&&|\|\||;|\n", command)]
    if not failed and any(PR_CREATE.match(part) for part in parts):
        return REMINDER
    later = (MERGE_OR_DEPLOY,) if failed else (MERGE_OR_DEPLOY, PUSH)
    return LATER if any(what.match(part) for part in parts for what in later) else None


def main() -> None:
    event = json.load(sys.stdin)
    name = event.get("hook_event_name", "PostToolUse")
    command = event.get("tool_input", {}).get("command", "")
    text = reminder(command, failed=name == "PostToolUseFailure")
    if text and shutil.which("mex"):
        output = {"hookEventName": name, "additionalContext": text}
        print(json.dumps({"hookSpecificOutput": output}))


if __name__ == "__main__":
    main()
