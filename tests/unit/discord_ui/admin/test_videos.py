"""«🎬 Видео» in Discord: the archive channel, taking videos off sale, prices, channels, delivery."""

from shop_bot.discord_ui.admin.forms import PREFIX
from shop_bot.discord_ui.admin.runtime import NEEDS_TELEGRAM
from shop_bot.discord_ui.reply import ModalSpec, Notice
from shop_bot.repos.uow import Uow
from shop_bot.services.channel_posts import CHANNEL_KEY as TELEGRAM_CHANNEL
from shop_bot.services.discord_archive import CHANNEL_KEY, DiscordVideo, jump_url
from shop_bot.services.render import Rendered
from tests.unit.discord_ui.admin.helpers import (
    OWNER,
    adm,
    calls,
    config,
    fits_discord,
    labels,
    person,
    press,
    submit,
    text_of,
)

GUILD, CHANNEL, MESSAGE = 10**17 + 1, 10**17 + 2, 10**17 + 3


async def modal(uow: Uow, user, packed: str) -> ModalSpec:
    reply = await press(uow, user, config(), packed)
    assert isinstance(reply, ModalSpec), reply
    return reply


async def archive_video(uow: Uow, message_id: int = MESSAGE) -> str:
    video = DiscordVideo(GUILD, CHANNEL, message_id, "clip.mp4", 1000)
    assert await uow.videos.capture_discord(video)
    return jump_url(GUILD, CHANNEL, message_id)


async def test_the_menu_card_and_the_archive_show_the_discord_channel(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    await uow.settings.set(CHANNEL_KEY, str(CHANNEL))
    await archive_video(uow)
    card = await press(uow, owner, cfg, adm("videos"))
    assert f"💬 Discord: канал-архив <#{CHANNEL}>, на продаже 1" in text_of(card)
    assert {"📦 Архив", "📺 Каналы", "💲 Цены", "🚚 Доставка"} <= set(labels(card))
    fits_discord(card)
    archive = await press(uow, owner, cfg, adm("video_archive"))
    assert "Discord 1" in text_of(archive) and {"➕ Добавить", "➖ Удалить"} <= set(labels(archive))
    assert "☁️ Импорт из Облака" not in labels(archive)
    fits_discord(archive)


async def test_adding_a_video_is_posting_it_in_the_archive_channel(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    how = await press(uow, owner, config(), adm("video_archive", "add"))
    assert "/archive_here" in text_of(how) and "выложите видео" in text_of(how)


async def test_a_video_is_taken_off_sale_by_its_message_link(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    url = await archive_video(uow)
    spec = await modal(uow, owner, adm("video_archive", "del"))
    assert spec.name == PREFIX + "video_del" and spec.inputs[0].paragraph
    nothing = await submit(uow, owner, cfg, spec, "никаких ссылок")
    assert isinstance(nothing, Notice) and "Не нашёл" in nothing.text
    done = await submit(uow, owner, cfg, spec, f"снять вот это: {url}")
    assert isinstance(done, Rendered) and "Снято с продажи: 1 из 1" in text_of(done)
    assert await uow.videos.count(platform="dc") == 0


async def test_prices_are_typed_in_modals_one_per_setting(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    panel = await press(uow, owner, cfg, adm("video_prices"))
    assert adm("video_prices", "set", 0, 1, "video_price_cents") in calls(panel)
    cents = await modal(uow, owner, adm("video_prices", "set", 0, 1, "video_price_cents"))
    assert cents.name == PREFIX + "video_setting.video_price_cents"
    await submit(uow, owner, cfg, cents, "2,5")
    assert await uow.settings.get("video_price_cents") == "250"
    options = await modal(uow, owner, adm("video_prices", "set", 0, 1, "video_options"))
    assert options.inputs[0].default
    shown = await submit(uow, owner, cfg, options, "1, 3")
    assert "Кнопки: 1, 3" in " ".join(labels(shown))
    low = await modal(uow, owner, adm("video_prices", "set", 0, 1, "video_min"))
    bad = await submit(uow, owner, cfg, low, "0")
    assert isinstance(bad, Notice) and "Попробуйте ещё раз" in bad.text


async def test_the_beginners_count_is_a_modal_and_importing_posts_stays_in_telegram(
    uow: Uow,
) -> None:
    owner, cfg = await person(uow, OWNER), config()
    spec = await modal(uow, owner, adm("video_starter", "count"))
    assert spec.name == PREFIX + "video_starter.count" and spec.inputs[0].default
    done = await submit(uow, owner, cfg, spec, "3")
    assert isinstance(done, Rendered) and await uow.settings.get("video_starter_count") == "3"
    imp = await press(uow, owner, cfg, adm("video_starter", "import"))
    assert isinstance(imp, Notice) and "только в Telegram" in imp.text


async def test_the_channels_page_shows_discord_and_telegram_needs_the_bot(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    page = await press(uow, owner, cfg, adm("video_sources"))
    assert "💬 Discord: закрытый канал-архив" in text_of(page)
    assert adm("video_sources", "tg") in calls(page)
    fits_discord(page)
    await uow.settings.set(TELEGRAM_CHANNEL, "-1001234")
    tg = await press(uow, owner, cfg, adm("video_sources", "tg"))
    assert isinstance(tg, Notice) and tg.text == NEEDS_TELEGRAM


async def test_a_telegram_channel_is_disconnected_with_a_modal(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    await uow.settings.set(TELEGRAM_CHANNEL, "-1001234")
    main = await modal(uow, owner, adm("video_sources", "main_keep"))
    assert main.name == PREFIX + "video_source" and main.arg == 0
    assert (await modal(uow, owner, adm("video_sources", "main_replace"))).arg == 1
    assert (await modal(uow, owner, adm("video_sources", "starter_change"))).arg == 2
    bad = await submit(uow, owner, cfg, main, "канал")
    assert isinstance(bad, Notice) and "-100" in bad.text
    done = await submit(uow, owner, cfg, main, "0")
    assert isinstance(done, Rendered) and "Сохранено" in text_of(done)
    assert await uow.settings.get(TELEGRAM_CHANNEL) == ""


async def test_the_cloud_import_is_a_telegram_matter(uow: Uow) -> None:
    owner = await person(uow, OWNER)
    reply = await press(uow, owner, config(), adm("videos_cloud"))
    assert isinstance(reply, Notice) and "только в Telegram" in reply.text


async def test_the_delivery_queue_opens(uow: Uow) -> None:
    owner, cfg = await person(uow, OWNER), config()
    queue = await press(uow, owner, cfg, adm("video_delivery"))
    assert "🎬 Видео › Доставка" in text_of(queue)
    assert isinstance(queue, Rendered)
    fits_discord(queue)
    listing = await press(uow, owner, cfg, adm("delivery_list", "list", 0, 1, "pending"))
    assert "Ожидают отправки" in text_of(listing)
