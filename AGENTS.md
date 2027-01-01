# Working on LittleBows

Production is the LittleBows shop bot and its Stars bot on the VPS. It is a copy of shopbot
(@gosputinbot), kept as its own repository. Every change reaches it
through this repository: branch → pull request → green CI → merge → `scripts/deploy.sh`.
There is no other way in.

## Rules

1. Never commit on `main` and never push to it. Start a branch from `origin/main`:
   `feature/…` or `fix/…`.
2. One pull request per change. Its description says what the user sees and how it was tested.
3. Merge only when every CI check is green: `gh pr checks <n>` shows only `pass` and `skipping`.
   Its exit code 0 is not enough: a check cancelled by its time limit exits 0 too. Never merge red,
   never skip a check, never use `--admin`.
   CI checks only the parts a change touches (`scripts/ci_parts.py`), so «skipped» on the others is normal.
4. Do not weaken CI to make it pass. That includes lowering `--cov-fail-under`, adding a
   `noqa`, `ty: ignore` or a deptry exception without a comment saying why, raising the size
   limits in `tests/architecture/test_slop.py`, and deleting or skipping tests. Fix the code.
5. Never change files on the server by hand: no scp, rsync, tar or editing over ssh. Reading
   logs and the database over ssh is fine. Production is updated only by
   `scripts/deploy.sh`, which deploys `origin/main` once its CI has passed.
6. Never commit secrets. `.env`, `data/`, `*.session` and backups stay out of git.

`.claude/hooks/guard.py` enforces rules 1, 3 and 5 for Claude Code. The `via-pull-request`
CI job turns `main` red if a commit lands without a merged pull request.
`.claude/hooks/fresh_main.py` refreshes `origin/main` (and fast-forwards local `main` when safe) on `SessionStart` and warns when a checkout starts behind `origin/main`.
`.claude/hooks/memory.py` reminds a session to update the mex memory right after `gh pr create`, and again
after each later push, merge and deploy, a failed one too.

## Parts of the bot

A part imports only the parts below it: `main.py` (it puts them together) → `handlers`, `middlewares`, `webapp`,
`webchat` → `services` → `payments`, `keyboards` → `repos` → `db`, `config`. `handlers/user` and `handlers/admin` do
not import each other. `tests/architecture/test_layers.py` holds the whole map and enforces it.

## Editable screens

Every screen a user sees is a DB screen built with `compose()` (`services/screens.py`): its
text, photo and buttons are editable by the owner in «🎨 Тексты и кнопки». Default texts and
buttons go into `services/seed_data.py` (or `seed_copier.py`) and, for databases that already
exist, into a migration. Dynamic data (names, amounts, progress) is added as `tail`/`head`;
buttons with dynamic labels fill a `slot:` button; a button that does something is a `sys:`
action listed in `SYS_LABELS`. Back/cancel buttons default to style `danger` and the premium
icon `5249324237650414347` (`back()` in seed_data). `tests/architecture/test_editable_screens.py`
enforces this for `handlers/user`; its allowlist of older hardcoded screens only shrinks.

## The Mini App

The only Mini App is the PixiJS game: source `prototypes/minigames-next/` (its own `docs/HANDOFF.md`),
its build in `src/shop_bot/webapp/next/`, served at `/next/` (`webapp/next_game.py`; `/` and
`/index.html`, the address of the one before it, lead there too). A pull request of the game brings its
source alone, never the build: CI builds it and tests that build. The server has no Node, so the build it
serves is in git too, and comes in a pull request of its own: `bash scripts/build_game.sh` before a deploy,
when `scripts/deploy.sh` says that main's game is newer than its build. CI compares that build with its own
byte for byte (`game`), and `src/shop_bot/webapp/next.source` names the sources it was made of. To look at a change in
the bot itself, build it (`pnpm install --frozen-lockfile --prefer-offline && node tools/build-assets.mjs && pnpm run build:bot`) and put `dist-bot/` in place of
`src/shop_bot/webapp/next/` without committing it. The source is not deployed (`.gitattributes`: `export-ignore`).

What the server answers the game is described once, in Python: `services/games/shapes/` (required: always sent;
`NotRequired`: only sometimes, its docstring says when). To add a field: the shape, then
`UPDATE_SERVER_SCHEMA=1 uv run pytest tests/webapp/test_server_schema.py`, then `pnpm run types:server` in the game's folder.

How its code is written (nothing allocated or rebuilt per frame, no stencil masks, check the current Pixi/GSAP
docs before using an API, measure before and after, suggest what you see) is in its `docs/CODE-RULES.md`: read it
before changing the game. A new window or screen is made ahead of its opening and registered in
`tests/perf/openings.ts` (zero canvases and zero uploads while it opens: `tests/bot/open-budget.spec.ts`); frame functions that
allocate fail `tests/unit/frame-guard.test.ts`. Both lists of old exceptions only shrink. Look values live only in its `src/design/` (`tests/unit/design-guard.test.ts`). «🎞 Пробники» open the
game with the window «ВЫИГРАЙ ВИДЕО» (`?open=video`; the old `?p=samples` too). The owner's editor and everything that names hidden settings go into
`src/screens/owner.ts`: the build puts it into `next/owner/`, and the server gives it only to an
admin (`webapp/owner_js.py`); its texts are in `src/i18n/owner/ru.ts` (Russian only). Players get the game only after
the owner's switch «🎡 Игра для всех» in «🍀 Зона удачи» (`services/games/new_game.py`); until then
the bot answers with the screen `game_soon`.

## Before you push

```bash
uv lock --check && uv run ruff format --check src tests .claude/hooks && uv run ruff check src tests .claude/hooks && uv run ty check --error-on-warning && uv run deptry . && uv run pytest -n auto --cov=shop_bot --cov-fail-under=97
```

```bash
npx --yes aislop@0.25.1 ci
```

## Deploy

```bash
bash scripts/deploy.sh
```

The script refuses anything but `origin/main` with green CI and a build of its own sources of the game. On the server it backs up the
code and `data/bot.db`, syncs the code, runs `uv sync`, restarts `littlebows` and writes the
commit to `/opt/littlebows/app/DEPLOYED`. If the bot does not come up it puts the old code back.
The server's Python version is `PYTHON` in the script: change it there, the next deploy moves the server to it.

If GitHub fails in the middle of a merge, the commit can land on `main` while the pull request
stays open and no CI runs for it. Do not merge it again and do not push to `main`: close the pull
request with a note, and the next merged pull request runs CI on `main` again.
Migrations run when the service starts, and a rollback does not undo them. A migration that
drops or rewrites data needs its own pull request that says so.

## The server

The address is not in the repository, which is public: `git config littlebows.host` (set once per
clone as `root@<address>`, ask the owner). Code in `/opt/littlebows/app`, systemd unit `littlebows`,
logs in `journalctl -u littlebows`, backups in `/opt/littlebows/backups`.
