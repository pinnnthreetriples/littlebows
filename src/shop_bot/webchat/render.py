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
again and no browser or Cloudflare keeps the old picture.

The bot draws in a process of its own (`drawn`), stopped after SECONDS: rlottie is native code,
and a Lottie made to be slow, huge or to crash it costs that process, never the bot's event loop
or memory. On Linux the process also has a limit of its own on CPU time and memory (`_limits`),
should the bot be gone before it ends. A Lottie of an absurd size, frame rate or length is
refused before a frame is drawn."""

import asyncio
import contextlib
import io
import sys
from asyncio.subprocess import PIPE

from PIL import Image
from rlottie_python import LottieAnimation

from shop_bot.webchat.missing import Missing

VERSION = 2
SIZE = 48  # px, the longer side
FPS = 20  # a frame every 50 ms: a whole number of milliseconds, so the loop keeps its pace
MAX_SECONDS = 10  # a longer animation is cut: Telegram's own are 3 s
QUALITY = 40  # lossy colour
ALPHA_QUALITY = 20  # the edges' transparency, the biggest part of each frame
SECONDS = 10  # a drawing that takes longer is stopped: Telegram's own take well under one
CPU_SECONDS = 20  # Linux: the drawing process ends by itself past this much CPU time
MEMORY = 1024 * 1024 * 1024  # Linux: the drawing process's address space, bytes
MAX_SIDE = 4096  # px: Telegram's are 512 or 100
MAX_RATE = 240  # frames a second: Telegram's are 30 or 60
MAX_TOTAL = MAX_RATE * 600  # frames: ten minutes at the highest rate
CHILD = "from shop_bot.webchat.render import main; main()"


async def drawn(lottie: bytes) -> bytes:
    """`webp` in a process of its own, stopped after SECONDS; Missing when it is not drawn. The
    process is gone when this returns, raises or is cancelled."""
    # -I: isolated, nothing of the working folder or PYTHON* variables is imported.
    child = await asyncio.create_subprocess_exec(
        sys.executable, "-I", "-c", CHILD, stdin=PIPE, stdout=PIPE, stderr=PIPE
    )
    try:
        out, err = await asyncio.wait_for(child.communicate(lottie), SECONDS)
    except TimeoutError as error:
        raise Missing(f"not drawn in {SECONDS} s") from error
    finally:
        if child.returncode is None:
            with contextlib.suppress(ProcessLookupError):
                child.kill()
            await child.wait()
    if child.returncode:
        raise Missing(err.decode(errors="replace").strip()[-300:] or "not drawn")
    return out


def _limits() -> None:
    if sys.platform != "win32":
        import resource

        resource.setrlimit(resource.RLIMIT_CPU, (CPU_SECONDS, CPU_SECONDS))
        resource.setrlimit(resource.RLIMIT_AS, (MEMORY, MEMORY))


def main() -> None:
    """The drawing process (`drawn`): a Lottie on stdin, its WebP on stdout."""
    _limits()
    try:
        picture = webp(sys.stdin.buffer.read())
    except Missing as error:
        sys.exit(f"Missing: {error}")
    sys.stdout.buffer.write(picture)
    sys.stdout.flush()


def webp(lottie: bytes) -> bytes:
    """The animation as a looping animated WebP; Missing when rlottie cannot read it. Slow
    (a fraction of a second) and native: the bot runs it through `drawn`."""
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
    if max(width, height) > MAX_SIDE or rate > MAX_RATE or total > MAX_TOTAL:
        raise Missing(f"an absurd Lottie: {width}x{height}, {total} frames at {rate}")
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
