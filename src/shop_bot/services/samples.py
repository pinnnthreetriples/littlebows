"""«🎞 Пробники»: what the Mini App shows of the preview videos and the owner's changes to them.

The title and the description are the owner's Russian texts; a player reads them in their
language, translated in the background like every owner's text (services/auto_translate.py,
kinds "sample_title" and "sample_text"), and in Russian until the translation is there. A hidden
sample (a fresh draft) is the admins' only: neither the list nor its files reach a player."""

from collections.abc import Callable
from typing import Any

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.config import Settings
from shop_bot.db.models.samples import TEXT_MAX, TITLE_MAX, Sample
from shop_bot.repos.uow import Uow
from shop_bot.services import auto_translate
from shop_bot.services.errors import Notice
from shop_bot.services.games import new_game
from shop_bot.services.sample_texts import text_of, title_of

# The address of one file of a sample (webapp/samples_api.py signs it for the asking user).
FileUrl = Callable[[Sample, str], str]
PAGE = "samples"  # the Mini App opens the samples' page at /next/?p=samples
NOT_FOUND = "Пробник не найден, обновите страницу."
EMPTY_TITLE = "Название не может быть пустым."


def page_url(base: str, edit: int = 0) -> str:
    """The Mini App's address that opens the samples' page; `edit` opens that sample's editor."""
    url = f"{new_game.url(base)}?p={PAGE}"
    return f"{url}&edit={edit}" if edit else url


def sample_json(sample: Sample, url: FileUrl, admin: bool) -> dict[str, Any]:
    body: dict[str, Any] = {
        "id": sample.id,
        "title": sample.title if admin else title_of(sample),
        "description": sample.description if admin else text_of(sample),
        "video": url(sample, sample.video_path),
        "cover": url(sample, sample.cover_path) if sample.cover_path else None,
    }
    if admin:
        body["visible"] = sample.visible
    return body


async def samples_json(uow: Uow, url: FileUrl, admin: bool) -> list[dict[str, Any]]:
    """The list as the page shows it: every sample to an admin, the visible ones to a player."""
    found = await uow.samples.all(visible_only=not admin)
    return [sample_json(s, url, admin) for s in found]


async def sample_of(uow: Uow, sample_id: int) -> Sample:
    sample = await uow.samples.get(sample_id)
    if sample is None:
        raise Notice(NOT_FOUND)
    return sample


def clean_title(value: object) -> str:
    if not isinstance(value, str) or len(value.strip()) > TITLE_MAX:
        raise Notice(f"Название — не длиннее {TITLE_MAX} символов.")
    if not value.strip():
        raise Notice(EMPTY_TITLE)
    return value.strip()


def clean_text(value: object) -> str:
    if not isinstance(value, str) or len(value.strip()) > TEXT_MAX:
        raise Notice(f"Описание — не длиннее {TEXT_MAX} символов.")
    return value.strip()


def set_texts(
    uow: Uow,
    texts: tuple[async_sessionmaker | None, Settings],
    sample: Sample,
    title: str | None,
    description: str | None,
) -> None:
    """Saves the Russian texts that changed; their old translations go, the new ones follow."""
    maker, config = texts
    if title is not None and title != sample.title:
        sample.title, sample.titles = title, {}
        auto_translate.queue(uow, maker, config, "sample_title", sample.id)
    if description is not None and description != sample.description:
        sample.description, sample.texts = description, {}
        if description:
            auto_translate.queue(uow, maker, config, "sample_text", sample.id)


async def move(uow: Uow, sample: Sample, step: int) -> None:
    """One place up (-1) or down (+1); the ends stay where they are."""
    order = await uow.samples.all()
    at = order.index(sample)
    to = at + step
    if not 0 <= to < len(order):
        return
    order[at], order[to] = order[to], order[at]
    for position, item in enumerate(order, start=1):
        item.position = position
