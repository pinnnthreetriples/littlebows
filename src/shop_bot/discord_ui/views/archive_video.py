"""«📂МОЙ АРХИВ📂» → a video: it is sent to the buyer's DMs again (`sys:archive_send:<issue_id>`)."""

from shop_bot.discord_ui.ctx import Ctx
from shop_bot.discord_ui.reply import Notice, Reply
from shop_bot.discord_ui.views.registry import dview
from shop_bot.services.discord_video import deliver_issue_to_discord
from shop_bot.services.errors import Notice as Refusal


@dview("archive_send")
async def archive_send_view(ctx: Ctx) -> Reply:
    """`ctx.arg` is the issue id; only the buyer's own videos are sent."""
    try:
        return Notice(await deliver_issue_to_discord(ctx.uow, ctx.user.id, ctx.arg))
    except Refusal as error:
        return Notice(str(error))
