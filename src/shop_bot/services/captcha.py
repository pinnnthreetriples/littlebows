import secrets

from aiogram.types import BufferedInputFile
from captcha.image import ImageCaptcha

from shop_bot.services.i18n import mark

REQUIRED = mark("Сначала пройдите проверку в боте: нажмите /start.")


def new_code() -> str:
    return "".join(secrets.choice("0123456789") for _ in range(5))


def image_of(code: str) -> BufferedInputFile:
    output = ImageCaptcha(width=250, height=90).generate(code)
    return BufferedInputFile(output.getvalue(), filename="captcha.png")
