"""A Lottie animation (a TGS sticker, unzipped) drawn once into a small looping animated WebP.

The page shows it as a plain picture: the browser plays it off the page's main thread, one file
serves every copy of the emoji and a reload takes it from the browser's cache. Before, the page
drew each Lottie itself as an SVG of hundreds of nodes, all moving at once, and fetched up to
800 KB of JSON for one emoji.

SIZE is a little under 1.2em of the chat's 16px text on a 3x phone screen (58 px), which looks
the same there; at 20 frames a second a Telegram emoji (3 s) is 60 frames, a file of 20-45 KB (a
small one 1-10 KB, against 100-800 KB of JSON). The qualities were picked by eye at 3x zoom, where
they look the same as 100. Before (56 px, 25 frames, 50/30) the files were 40% bigger and took a
third longer to draw.

VERSION names the drawing: it is in the kept files' folder (emoji.py) and in the pictures'
addresses (emoji_routes.py, static/emoji.js), so a change of the numbers below draws every emoji
again and no browser or Cloudflare keeps the old picture."""

import io

from PIL import Image
from rlottie_python import LottieAnimation

from shop_bot.webchat.files import Missing

VERSION = 2
SIZE = 48  # px, the longer side
FPS = 20  # a frame every 50 ms: a whole number of milliseconds, so the loop keeps its pace
MAX_SECONDS = 10  # a longer animation is cut: Telegram's own are 3 s
QUALITY = 40  # lossy colour
ALPHA_QUALITY = 20  # the edges' transparency, the biggest part of each frame


def webp(lottie: bytes) -> bytes:
    """The animation as a looping animated WebP; Missing when rlottie cannot read it. Slow
    (a fraction of a second): run it in a thread."""
    try:
        text = lottie.decode()
    except UnicodeDecodeError as error:
        raise Missing("not a Lottie") from error
    # Freed when collected: the library's `with` frees it a second time.
    animation = LottieAnimation.from_data(text)
    frames = _frames(animation)
    out = io.BytesIO()
    frames[0].save(
        out,
        "WEBP",
        save_all=True,
        append_images=frames[1:],
        duration=1000 // FPS,
        loop=0,
        quality=QUALITY,
        alpha_quality=ALPHA_QUALITY,
        method=6,
        minimize_size=True,
    )
    return out.getvalue()


def _frames(animation: LottieAnimation) -> list[Image.Image]:
    total = animation.lottie_animation_get_totalframe()
    rate = animation.lottie_animation_get_framerate()
    width, height = animation.lottie_animation_get_size()
    if total < 1 or rate <= 0 or width <= 0 or height <= 0:  # what rlottie could not read
        raise Missing("not a Lottie")
    scale = SIZE / max(width, height)
    size = (max(1, round(width * scale)), max(1, round(height * scale)))
    count = max(1, min(round(total / rate * FPS), FPS * MAX_SECONDS))
    frames = []
    for index in range(count):
        number = min(total - 1, int(index * rate / FPS))
        pixels = animation.lottie_animation_render(frame_num=number, width=size[0], height=size[1])
        # rlottie's pixels are premultiplied BGRA: "BGRa" undoes it, or the edges come out dark.
        frames.append(Image.frombuffer("RGBA", size, pixels, "raw", "BGRa", 0, 1))
    return frames
