"""The typed values of the one-off broadcast in Discord, as modals: the text, its text in another
language and the buttons-links (`handlers/admin/broadcast.py` with the text from the form
instead of a message)."""

from shop_bot.discord_ui.admin.broadcast import draft_page
from shop_bot.discord_ui.admin.fit import finalize
from shop_bot.discord_ui.admin.forms import FORMS, SPLIT, form, long_form
from shop_bot.discord_ui.reply import Reply
from shop_bot.handlers.admin.broadcast import _draft, _links
from shop_bot.handlers.admin.link_picker import parse_own
from shop_bot.handlers.context import Ctx as TgCtx
from shop_bot.keyboards.callbacks import AdmCb
from shop_bot.services import link_buttons
from shop_bot.services.errors import Notice as ServiceNotice
from shop_bot.services.i18n import BASE, LANGS

SPLIT["broadcast_variant"] = "lang"
FORMS.update(
    {
        "broadcast_msg": long_form(
            "Разовая рассылка",
            "Текст сообщения",
            "увидят все сразу",
        ),
        "broadcast_links": long_form(
            "Кнопки-ссылки",
            "Текст | ссылка, по одной в строке",
            "Скидка 20% | https://example.com/sale",
        ),
        **{
            f"broadcast_variant.{code}": long_form(
                f"Текст: {LANGS[code]}"[:45],
                "Текст для этого языка",
                "",
            )
            for code in LANGS
            if code != BASE
        },
    }
)


@form("broadcast_msg")
async def on_message(tg: TgCtx, _arg: int, text: str) -> Reply:
    if not text:
        raise ServiceNotice("Напишите текст сообщения.")
    draft = {"text": text, "buttons": [], "variants": {}}
    await tg.put(broadcast=draft)
    return await draft_page(tg, draft)


@form("broadcast_links")
async def on_links(tg: TgCtx, _arg: int, text: str) -> Reply:
    """Own links are added to the buttons already chosen."""
    draft = await _draft(tg)
    draft["buttons"] = link_buttons.with_links(draft.get("buttons", []), parse_own(text))
    await tg.put(broadcast=draft)
    return finalize(await _links(tg, draft, AdmCb(section="broadcast")))


def _variant_form(code: str) -> None:
    async def work(tg: TgCtx, _arg: int, text: str) -> Reply:
        if not text:
            raise ServiceNotice("Напишите текст для этого языка.")
        draft = await _draft(tg)
        draft["variants"] = {**draft["variants"], code: text}
        await tg.put(broadcast=draft)
        return await draft_page(tg, draft)

    form(f"broadcast_variant.{code}")(work)


for _code in LANGS:
    if _code != BASE:
        _variant_form(_code)
