# Working on LittleBows

Production is the LittleBows shop bot and its Stars bot on the VPS. It is a copy of shopbot
(@gosputinbot), kept as its own repository. Every change reaches it
through this repository: branch → pull request → green CI → merge → `scripts/deploy.sh`.
There is no other way in.

## Rules

1. Never commit on `main` and never push to it. Start a branch from `origin/main`:
   `feature/…` or `fix/…`.
2. One pull request per change. Its description says what the user sees and how it was tested.
3. Merge only when every CI check is green: `gh pr checks <n>` exits 0. Never merge red,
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
`/index.html`, the address of the one before it, lead there too). The server has no Node, so the
build is committed: after any change of the game run, in that folder,
`npm ci && node tools/build-assets.mjs && npm run build:bot` and replace `src/shop_bot/webapp/next/`
with `dist-bot/`. The `game` CI job fails when the two differ. The source is not deployed
(`.gitattributes`: `export-ignore`).

Look values live only in its `src/design/` (`tests/unit/design-guard.test.ts`). «🎞 Пробники» are the
page `/next/?p=samples`. The owner's editor and everything that names hidden settings go into
`src/screens/owner.ts`: the build puts it into `next/owner/`, and the server gives it only to an
admin (`webapp/owner_js.py`); its texts are in `src/i18n/owner/ru.ts` (Russian only). Players get the game only after
the owner's switch «🎡 Игра для всех» in «🍀 Зона удачи» (`services/games/new_game.py`); until then
the bot answers with the screen `game_soon`.

## Before you push

```bash
uv lock --check && uv run ruff format --check src tests .claude/hooks && uv run ruff check src tests .claude/hooks && uv run ty check --error-on-warning && uv run deptry . && uv run pytest -n auto --cov=shop_bot --cov-fail-under=79
```

```bash
npx --yes aislop@0.13.1 ci
```

## Deploy

```bash
bash scripts/deploy.sh
```

The script refuses anything but `origin/main` with green CI. On the server it backs up the
code and `data/bot.db`, syncs the code, runs `uv sync`, restarts `littlebows` and writes the
commit to `/opt/littlebows/app/DEPLOYED`. If the bot does not come up it puts the old code back.

If GitHub fails in the middle of a merge, the commit can land on `main` while the pull request
stays open and no CI runs for it. Do not merge it again and do not push to `main`: close the pull
request with a note, and the next merged pull request runs CI on `main` again.
Migrations run when the service starts, and a rollback does not undo them. A migration that
drops or rewrites data needs its own pull request that says so.

## Test stand

```bash
bash scripts/deploy_test.sh [ref]
```

A second copy of the bot on the same server for trying a branch before it is merged: folder
`/opt/littlebows-test`, its own `data/bot.db`, systemd unit `littlebows-test`, its own test bot,
web server on port 8082 (`https://games-test.noxxshop.com`, a second public hostname of the same
Cloudflare tunnel). The script puts any commit there (default `HEAD`), needs no CI and never
writes inside `/opt/littlebows`. The stand carries only the new Mini App (`prototypes/minigames`
of `origin/feature/minigames-prototype`): the old page's files are not put there, and both the
Mini App's address and the test bot's menu button open the new home screen.
The test bot's token lives only in the stand's `.env`; the first run reads it from
`~/.littlebows-test-token`. Rule 5 holds for the stand too: it changes only through this script.

The server: `root@144.31.102.56`, code in `/opt/littlebows/app`, systemd unit `littlebows`, logs
in `journalctl -u littlebows`, backups in `/opt/littlebows/backups`.
