"""The newbies' scenarios: the first plays of a new Telegram player go by a fixed list of outcomes
and end with a video (db/models/scenarios.py).

A newbie is a Telegram player with no play at all and no run. Their first play of the day's free
try or a won one, in any enabled game, gets a random enabled scenario for good; from then on each
such play gives exactly the outcome of the run's next step, in whatever game it is played: the
server takes that game's prize of this kind (the wheel stops on it, the mines show its rank). Such
a play is outside the hidden limits (policy.py) and its video does not count in the player's
weekly cap. A bought try never plays a step: it draws as usual and the run waits.

Nothing is forced when it cannot be: no enabled scenario, a scenario switched off (its runs wait
until it is on again), or a game with no prize of the step's kind (the archive cannot pay one, or
the owner removed it) — the play is an ordinary one and the run does not move.

The run is started and moved inside the play's lock and transaction (play.py), so a double tap
neither plays a step twice nor starts two runs; `newbie_runs.user_id` is unique as well."""

import random
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime

from shop_bot.db.models.games import GamePlay, GamePrize
from shop_bot.db.models.scenarios import NewbieRun, NewbieScenario
from shop_bot.repos.uow import Uow
from shop_bot.services.games.policy import BOUGHT
from shop_bot.services.identity import is_discord, is_web_guest
from shop_bot.services.personal_discount import SCENARIO, grant

TRY1, TRY3, EMPTY, VIDEO = "try1", "try3", "empty", "video"
# What a step gives: (videos, tries); a step of videos takes the game's smallest prize of videos.
# A discount is never a step: an «empty» step takes a prize that gives nothing at all.
KINDS = {TRY1: (0, 1), TRY3: (0, 3), EMPTY: (0, 0)}
LABELS = {TRY1: "+1", TRY3: "+3", EMPTY: "пусто", VIDEO: "🎬"}
# The scenarios as seeded (services/seed.py): (title, steps, enabled).
SEEDED = (
    ("Сценарий А", [TRY1, TRY3, EMPTY, EMPTY, VIDEO], True),
    ("Сценарий Б", [TRY3, EMPTY, EMPTY, VIDEO], True),
    ("Сценарий В", [TRY1, TRY1, VIDEO], False),
)


@dataclass(frozen=True)
class Scripted:
    """A play that is a step of a run: the run (just started, or going on) and its prize."""

    run: NewbieRun
    step: str
    prize: GamePrize


def prize_for(prizes: Sequence[GamePrize], step: str) -> GamePrize | None:
    """The prize of `prizes` that gives the step's outcome; None when the game has none. A prize
    the players see at 0% (weight 0) is never forced."""
    prizes = [p for p in prizes if (p.weight or 0) > 0]
    if step == VIDEO:
        videos = [p for p in prizes if p.videos_count > 0]
        return min(videos, key=lambda p: (p.videos_count, p.id)) if videos else None
    want = KINDS.get(step)
    plain = (p for p in prizes if not p.discount_pct)
    return next((p for p in plain if (p.videos_count, p.tries_count) == want), None)


def tries_of(scenarios: Sequence[NewbieScenario]) -> set[int]:
    """The prizes of tries the scenarios play (1, 3): the editor keeps them while one is on."""
    return {KINDS[s][1] for scenario in scenarios for s in scenario.steps if s in (TRY1, TRY3)}


async def scripted(
    uow: Uow,
    user_id: int,
    source: str,
    prizes: Sequence[GamePrize],
    now: datetime,
    rng: random.Random,
) -> Scripted | None:
    """The step this play plays (starting the newbie's run), or None: an ordinary play.
    `prizes` are what the game can pay out now; `now` is UTC."""
    if source == BOUGHT or is_discord(user_id) or is_web_guest(user_id):
        return None
    run = await uow.scenarios.run_of(user_id)
    if run is None:
        return await _start(uow, user_id, prizes, now, rng)
    if run.finished_at is not None:
        return None
    scenario = await uow.scenarios.scenario(run.scenario_id)
    if scenario is None or not scenario.enabled or run.step >= len(scenario.steps):
        return None
    step = scenario.steps[run.step]
    prize = prize_for(prizes, step)
    return Scripted(run, step, prize) if prize is not None else None


async def _start(
    uow: Uow, user_id: int, prizes: Sequence[GamePrize], now: datetime, rng: random.Random
) -> Scripted | None:
    """A newbie's first play: a random enabled scenario whose first step this game can give."""
    if await uow.scenarios.has_played(user_id):
        return None
    fits = [
        (s, prize)
        for s in await uow.scenarios.scenarios(only_enabled=True)
        if s.steps and (prize := prize_for(prizes, s.steps[0])) is not None
    ]
    if not fits:
        return None
    scenario, prize = rng.choice(fits)
    run = await uow.scenarios.start(user_id, scenario.id, now)
    return Scripted(run, scenario.steps[0], prize)


async def played(uow: Uow, step: Scripted, play: GamePlay, video_link_id: int | None) -> bool:
    """The play `play` was the run's step: the run moves on, and ends after its last step.
    True when it ended with the newbie's offer."""
    run = step.run
    play.scenario_run_id = run.id
    run.step += 1
    run.last_play_at = play.created_at
    scenario = await uow.scenarios.scenario(run.scenario_id)
    offered = False
    if scenario is not None and run.step >= len(scenario.steps):
        offered = await finished(uow, run, play.created_at, video_link_id)
    await uow.flush()
    return offered


async def finished(uow: Uow, run: NewbieRun, at: datetime, video_link_id: int | None) -> bool:
    """The run is over: its last step (the video) was played. The one place a run ends, and the
    newbie's offer starts from it (services/newbie_offer.py): the personal discount is given
    here, in the play's transaction, once. True when it was (`run.offer_at` is set)."""
    run.finished_at = at
    run.video_link_id = video_link_id
    if await grant(uow, run.user_id, at, SCENARIO) is not None:
        run.offer_at = at
    await uow.flush()
    return run.offer_at is not None


async def set_enabled(uow: Uow, scenario_id: int, enabled: bool) -> NewbieScenario | None:
    scenario = await uow.scenarios.scenario(scenario_id)
    if scenario is not None:
        scenario.enabled = enabled
        await uow.flush()
    return scenario
