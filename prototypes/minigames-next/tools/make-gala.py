"""The crystal ball a won video is born from in «Барабаны» (games/reels/gala/orb.ts): a violet galaxy that turns in it, a glass over it that stands still.

    python3 tools/make-gala.py          writes art/rl_go_sky.png and art/rl_go_glass.png
"""

from pathlib import Path

import numpy as np
from PIL import Image

ART = Path(__file__).resolve().parent.parent / "art"
N, OVER = 420, 2  # the picture's side; how many times finer it is painted


def soft(a: np.ndarray, s: float) -> np.ndarray:
    """A blur `s` px wide."""
    n = round(3 * s) + 1
    k = np.exp(-((np.arange(-n, n + 1) / s) ** 2) / 2)
    for axis in (0, 1):
        a = np.apply_along_axis(np.convolve, axis, a, k / k.sum(), mode="same")
    return a


def noise(rng: np.random.Generator, w: int, h: int, octaves: int) -> np.ndarray:
    """Soft noise that goes on into itself across (`w`: round the ball), 0..1."""
    out = np.zeros((h, w))
    for o in range(octaves):
        cells = 4 * 2**o
        grid = rng.random((max(2, cells * h // w) + 4, cells))
        grid = np.concatenate([grid[:, -3:], grid, grid[:, :3]], axis=1)
        across, down = round(grid.shape[1] * w / cells), round(grid.shape[0] * h / (grid.shape[0] - 3))
        big = np.asarray(Image.fromarray(grid.astype(np.float32)).resize((across, down), Image.Resampling.BICUBIC))
        off = round(3 * w / cells)
        out += big[:h, off : off + w] / 2**o
    out -= out.min()
    return out / out.max()


def mix(stops: list[tuple[float, tuple[int, int, int]]], v: np.ndarray) -> np.ndarray:
    at = [s[0] for s in stops]
    return np.stack([np.interp(v, at, [s[1][c] for s in stops]) for c in range(3)], axis=-1)


def disc() -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    size = N * OVER
    y, x = np.mgrid[0:size, 0:size]
    x, y = (x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1
    return x, y, np.hypot(x, y)


def save(rgb: np.ndarray, a: np.ndarray, name: str) -> None:
    out = np.dstack([np.clip(rgb, 0, 255), np.clip(a, 0, 1) * 255]).astype(np.uint8)
    # shrunk with its light laid in, or its clear edge would grow dark
    Image.fromarray(out, "RGBA").convert("RGBa").resize((N, N), Image.Resampling.LANCZOS).convert("RGBA").save(ART / f"{name}.png")


def sky() -> None:
    """Two arms of light wound round a golden heart, dust between them, stars."""
    rng = np.random.default_rng(7)
    x, y, r = disc()
    size = len(r)
    turn = np.arctan2(y, x) / (2 * np.pi) % 1
    wound = turn + 0.62 * np.log(r + 0.07)
    web = noise(rng, 1024, 512, 6)
    at = lambda u, v: web[np.clip((v * 511).astype(int), 0, 511), ((u % 1) * 1024).astype(int) % 1024]  # noqa: E731 one line of the paint
    smoke = soft(at(wound, r * 0.55), 1.2)
    fine = soft(at(wound * 2 + 0.3, r * 0.9 + 0.1), 0.8)
    arms = (0.5 + 0.5 * np.cos(2 * np.pi * 2 * (wound + 0.09 * (smoke - 0.5)))) ** 1.6
    light = np.clip(arms * (0.1 + 1.45 * smoke**1.3) + 0.8 * (fine - 0.45), 0, 1.2) * (1 - 0.45 * r)
    threads = np.clip(1 - np.abs(fine - 0.5) * 16, 0, 1) * (0.25 + arms) * 0.5
    rgb = mix([(0, (22, 6, 66)), (0.25, (70, 18, 160)), (0.5, (168, 44, 226)), (0.72, (255, 92, 214)), (0.9, (255, 190, 236)), (1.2, (255, 248, 255))], light + threads * 0.4)
    heart = np.exp(-((r / 0.2) ** 2))
    halo = np.exp(-((r / 0.46) ** 2))
    rgb += halo[..., None] * np.array([120, 58, 12]) + heart[..., None] * np.array([255, 190, 90])
    for _ in range(120):
        a, d, k = rng.random() * 2 * np.pi, np.sqrt(rng.random()) * 0.93, rng.random() ** 6
        cx, cy = (np.cos(a) * d + 1) / 2 * size, (np.sin(a) * d + 1) / 2 * size
        reach = int(6 + 40 * k)
        x0, y0 = int(cx) - reach, int(cy) - reach
        if min(x0, y0) < 0 or max(x0, y0) + 2 * reach >= size:
            continue
        sy, sx = np.mgrid[0 : 2 * reach, 0 : 2 * reach]
        dx, dy = np.abs(sx + x0 - cx), np.abs(sy + y0 - cy)
        fall = np.clip(1 - np.hypot(dx, dy) / reach, 0, 1) ** 2
        star = np.exp(-(np.hypot(dx, dy) / (1.4 + 3 * k)) ** 2) + (0.8 * fall * (np.exp(-dx / (0.8 + k)) + np.exp(-dy / (0.8 + k))) if k > 0.12 else 0)
        rgb[y0 : y0 + 2 * reach, x0 : x0 + 2 * reach] += star[..., None] * np.array([255, 236, 190])
    # it is a ball: darker to its edge
    rgb *= (1 - 0.55 * np.clip((r - 0.55) / 0.45, 0, 1) ** 2)[..., None]
    save(rgb, np.clip((0.985 - r) * size / 4, 0, 1), "rl_go_sky")


def glass() -> None:
    """What does not turn: the light on the glass, its bright rim, the dark under it."""
    x, y, r = disc()
    size = len(r)
    inside = np.clip((0.985 - r) * size / 4, 0, 1)
    rim = np.exp(-(((r - 0.965) / 0.02) ** 2)) * (0.45 + 0.55 * np.clip(-y * 0.8 - x * 0.4 + 0.3, 0, 1))
    low = np.clip((r - 0.62) / 0.36, 0, 1) ** 2 * np.clip(y * 0.9 + x * 0.35, 0, 1)
    u, v = x * 0.8 + y * -0.6, x * 0.6 + y * 0.8
    window = np.clip(1.15 - np.hypot((u + 0.09) / 0.4, (v + 0.66) / 0.15) ** 4, 0, 1) * np.clip(0.9 - (v + 0.66) * 2.2, 0.15, 1)
    spot = np.exp(-(((x - 0.52) / 0.07) ** 2 + ((y - 0.6) / 0.05) ** 2))
    light = np.clip(0.8 * rim + 0.62 * soft(window, 2) + 0.5 * spot + 0.55 * low * np.clip((r - 0.8) / 0.15, 0, 1), 0, 1)
    shade = 0.42 * np.clip((r - 0.7) / 0.28, 0, 1) ** 2 * (1 - light)
    a = np.clip(light + shade, 0, 1)
    tone = np.array([255, 236, 255]) * light[..., None] + np.array([20, 4, 60]) * shade[..., None]
    save(tone / np.maximum(a, 1e-3)[..., None], a * inside, "rl_go_glass")


if __name__ == "__main__":
    sky()
    glass()
