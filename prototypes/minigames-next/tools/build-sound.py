"""The game's sounds: cuts, levels and packs them into src/audio/files (run by hand, after a recipe below changes).

  uv run --no-project --with numpy python tools/build-sound.py --packs <folder of the packs> --studio <original takes> --music <folder of the six mp3> --whole <folder> [--only effects,music]

`--whole` keeps the whole files (the bank, the tunes, places.json) between runs outside the repository. tools/cut-sound.py cuts the
selected group into what the game loads. For --only music, keep effects.ogg and effects.m4a in that folder for the timing marks.

The recordings are not in the repository, which is public: the BOOM Library licence lets them sound inside the game and forbids handing
them out as sounds. So the effects go cut and mixed into ONE file, and only the parts of it, each of many sounds, are committed.
Music: CC BY 4.0, credits in docs/SOUND.md.

Every file is written twice, .ogg (Opus) and .m4a (AAC): iPhones before iOS 18.4 cannot decode Ogg.
A decoder may add or cut some silence at the start (AAC does): each file of effects starts with a mark at MARK s, and the game counts
its times from where it finds it (src/audio/files.ts).
"""

import argparse
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

SR = 48000
OUT = Path()  # `--whole`
MARK, FIRST, GAP = 0.05, 0.2, 0.06
WISP, UI, RAW = "Boom Library Magic Wisp/Magic Wisp DS", "Casual_UI_DS", "Boom Library Magic Wisp/Magic Wisp CK"

# name: (folder, file, hit in the file ms, before the hit ms, after it ms, loudness dB[, where this one's hit stands from the sound's own ms]);
# several are laid hit on hit. Loudness is that of the loudest 50 ms over 500 Hz: what a phone's speaker plays.
# One ladder for the whole game: a button -24 < a tap on the wheel -19 < a stage -16 < the turbo, the stop -14 < a small win -13 < a big one
# -11.5 < the jackpot, the blast -10.
Cut = tuple
EFFECTS: dict[str, list[Cut]] = {
    # the blows are sharp and mostly of the second pack (Casual_UI_DS), the air and the tails of the first (Magic Wisp)
    # everywhere: a button; "no"; a tick or a seal is stamped; a thing has come to its place; money has come; the screen flies by
    "tap": [(UI, "UIClick_CLICK-Playful", 3420, 18, 100, -23)],
    "deny": [(UI, "UIMisc_DENY-Stop", 290, 25, 260, -19)],
    "stamp": [(UI, "UIClick_CONFIRM-Check", 480, 40, 330, -19)],
    "take": [(UI, "UIClick_CONFIRM-Playful", 5945, 20, 260, -19), (WISP, "MAGPoof_POOF LIGHT-Etherial Draw", 5195, 20, 380, -23)],
    "money": [(UI, "UIMisc_MATCH-Building Blocks", 2715, 40, 260, -17), (WISP, "MAGMisc_IMPACT NEUTRAL-Hidden Path", 4415, 30, 220, -20), (UI, "UIClick_CONFIRM-Money Pot", 2090, 30, 330, -18)],
    "swing": [(WISP, "DSGNWhsh_WHOOSH NEUTRAL-Boomerang", 615, 240, 420, -18)],
    # the wheel: the press, the camera's rush, the player's taps, the meter's stages, the turbo; it stops; the number's count, its last blow
    "press": [(UI, "UIClick_CLICK-Classic", 1555, 6, 130, -17), (WISP, "DSGNWhsh_WHOOSH NEUTRAL-Boomerang", 10815, 14, 200, -18)],
    "launch": [(WISP, "MAGSpel_SWIRL NEUTRAL-Whirlwind", 440, 250, 900, -17)],
    "tap0": [(WISP, "DSGNWhsh_WHOOSH NEUTRAL-Boomerang", 610, 14, 260, -20)],
    "tap1": [(WISP, "DSGNWhsh_WHOOSH NEUTRAL-Boomerang", 4100, 14, 280, -19.5)],
    "tap2": [(WISP, "DSGNWhsh_WHOOSH NEUTRAL-Boomerang", 10815, 14, 280, -19)],
    "stage1": [(UI, "UIClick_CLICK-Playful", 260, 12, 120, -17), (WISP, "MAGPoof_POOF NEUTRAL-Purista", 355, 16, 800, -18)],
    "stage2": [(UI, "UIMvmt_POP UP-Short Appearance", 4090, 8, 250, -15.5), (WISP, "MAGPoof_POOF NEUTRAL-Purista", 15725, 16, 900, -18)],
    "turbo": [(UI, "MAGPoof_POOF-Power Puff", 4710, 40, 500, -14), (WISP, "DSGNWhsh_WHOOSH NEUTRAL-Arcane Gust", 495, 90, 700, -15.5), (WISP, "MAGMisc_IMPACT NEUTRAL-Celeris", 1115, 90, 500, -20)],
    "stop": [(UI, "UIMisc_MATCH-Align", 5275, 16, 180, -16.5), (WISP, "DSGNWhsh_WHOOSH LIGHT-Fairy Dust", 28170, 20, 500, -21)],
    "count": [(UI, "UIClick_CLICK-Tacky", 3040, 10, 60, -26)],
    "slam": [(UI, "UIMvmt_POP UP-Short Appearance", 4090, 8, 250, -14.5), (WISP, "MAGSpel_CAST LIGHT-Enchanto", 12960, 14, 450, -15.5)],
    # (the big ones' last blow)
    "crown": [(UI, "MAGPoof_POOF-Power Puff", 13340, 15, 900, -10.5), (WISP, "MAGSpel_CAST LIGHT-Enchanto", 12960, 14, 450, -12), (WISP, "MAGPoof_POOF NEUTRAL-Fairy Powder", 5610, 40, 1600, -16.5)],
    # the prize: it flies out of its cell, lands and opens (the blow: the window's burst); the jackpot's fireworks; the empty box drops
    "win1": [(UI, "UIMvmt_WHOOSH NEUTRAL-Swiftrush", 6750, 220, 260, -21, -200), (UI, "MAGPoof_POOF-Mystery Box", 345, 20, 650, -13.5), (UI, "MAGPoof_POOF-Swirlsnap", 7100, 20, 200, -14.5)],
    "win2": [(UI, "UIMvmt_WHOOSH NEUTRAL-Swiftrush", 6750, 220, 260, -21, -800), (UI, "UIMvmt_WHOOSH NEUTRAL-Rush Ripple", 795, 480, 30, -20), (UI, "MAGPoof_POOF-Mystery Box", 345, 20, 900, -12.7), (UI, "MAGPoof_POOF-Swirlsnap", 7100, 20, 260, -13.7), (WISP, "MAGPoof_POOF NEUTRAL-Fairy Powder", 16450, 30, 1300, -19)],
    "win3": [(UI, "UIMvmt_WHOOSH NEUTRAL-Swiftrush", 6750, 220, 260, -21, -1400), (UI, "UIMvmt_WHOOSH NEUTRAL-Rush Ripple", 3805, 500, 30, -20), (UI, "MAGPoof_POOF-Wizzard Whip", 15840, 50, 1500, -11), (UI, "MAGPoof_POOF-Power Puff", 240, 30, 1000, -12), (WISP, "MAGPoof_POOF NEUTRAL-Fairy Powder", 16450, 30, 1900, -17)],
    "salvo": [(UI, "MAGPoof_POOF-Pop Rocket", 7445, 200, 420, -16.5)],
    "miss": [(UI, "UIMvmt_WHOOSH NEUTRAL -Soft Blow", 545, 250, 200, -25, -400), (UI, "MAGPoof_POOF-Bubble Stumble", 5545, 60, 350, -17)],
    # the chests: one lands, one opens (it frets first), a card given for a key goes up in smoke
    "chestLand": [(UI, "UIMisc_MATCH-Building Blocks", 2715, 40, 260, -17), (WISP, "MAGMisc_IMPACT NEUTRAL-Hidden Path", 4415, 30, 220, -20)],
    "chest": [(UI, "MAGPoof_POOF-Charm", 485, 40, 900, -14), (UI, "MAGPoof_POOF-Mystery Box", 345, 20, 1100, -16), (WISP, "MAGPoof_POOF NEUTRAL-Fairy Powder", 11580, 40, 1500, -19.5)],
    "gone": [(WISP, "MAGPoof_POOF NEUTRAL-Evaporate", 385, 210, 420, -17)],
    # the secret room's door: the key turns in the lock, the leaves burst open, the camera is drawn through, the room is there
    "lock": [(UI, "UIMisc_MATCH-Building Blocks", 5245, 20, 300, -16), (WISP, "MAGMisc_IMPACT NEUTRAL-Hidden Path", 605, 30, 260, -18)],
    "leaves": [(UI, "UIMvmt_WHOOSH NEUTRAL-Rush Ripple", 3805, 650, 30, -17), (UI, "MAGPoof_POOF-Power Puff", 4710, 40, 700, -14), (WISP, "DSGNWhsh_WHOOSH NEUTRAL-Arcane Gust", 3960, 90, 1000, -15)],
    "tunnel": [(WISP, "DSGNWhsh_WHOOSH NEUTRAL-Tranquil Zephyr", 5660, 850, 1250, -18), (WISP, "MAGMisc_BED NEUTRAL-Fujin", 16000, 500, 1900, -21)],
    "arrive": [(WISP, "MAGPoof_POOF NEUTRAL-Purista", 355, 16, 900, -18)],
    # «Сапёр»: the wand's touch, the hat lands, a prize is shown, the fuse beats, the blast
    "wand": [(WISP, "DSGNWhsh_WHOOSH NEUTRAL-Boomerang", 615, 300, 120, -20), (UI, "UIMvmt_POP UP-Short Appearance", 4090, 8, 160, -20)],
    "hat": [(UI, "UIMvmt_POP UP-Classic Call", 1940, 30, 120, -17), (UI, "MAGPoof_POOF-Bubble Stumble", 2905, 40, 260, -19)],
    "reveal": [(UI, "UIMvmt_WHOOSH NEUTRAL-Rush Ripple", 3805, 320, 30, -22), (UI, "MAGPoof_POOF-Whoop Whoop", 2540, 20, 420, -14.5), (WISP, "MAGPoof_POOF NEUTRAL-Fairy Powder", 5610, 40, 900, -21)],
    "blast": [(WISP, "MAGPoof_POOF DARK-Atantaru", 380, 20, 800, -10), (UI, "MAGPoof_POOF-Swishbang", 6210, 20, 600, -12), (WISP, "MAGPoof_POOF NEUTRAL-Houdini", 5405, 40, 1500, -17)],
}
# the same small hall round the big ones (dB of its own sound to the dry one): it makes one place of two packs and hides the cuts
HALL = {"stop": -17, "slam": -18, "crown": -15, "win1": -17, "win2": -16, "win3": -15, "salvo": -14, "chestLand": -18, "chest": -16, "lock": -15, "leaves": -15, "reveal": -16, "blast": -13, "take": -22, "money": -18, "stage2": -20, "turbo": -18}
HALL_S = 0.45
# what is under LOWS_HZ goes down by this many dB
LOWS, LOWS_HZ = -6, 260
# the wind of the wheel, a loop: (folder, file, from s, length s, loudness)
WIND = (WISP, "MAGMisc_BED NEUTRAL-Fujin", 14.0, 5.0, -17.0)
LOOP_MIX = 0.8

# file, the pieces of it that are played one after another [from s, to s], the fade at the end s, and how much its lows go down, dB
# (then how much louder it is made, its peaks held): all of them are equally loud on a phone, not only in headphones.
# Every tune comes to a rest of its own about 2 s before its end: there the next one comes in (`over` in src/design/parts/sound.ts), so
# two tunes never play over each other. A second piece goes on where the same bars come again: the join is on a strike both have.
TUNES = {
    "black-waltz": ("The Black Waltz", [(23.0, 85.0)], 2.6, -2),
    "show-must-be-go": ("The Show Must Be Go", [(0.0, 40.376), (180.013, 211.8)], 1.0, -5),
    "one-eyed-maestro": ("One-eyed Maestro", [(18.0, 115.9)], 1.0, 0),
    "magic-escape-room": ("Magic Escape Room", [(0.0, 80.95)], 2.5, -12, 5),
    "snow-queen": ("The Snow Queen", [(0.0, 51.9)], 1.6, -3),
    "carnivale-intrigue": ("Carnivale Intrigue", [(0.0, 37.909), (159.173, 197.4)], 0.6, -8),
}
MUSIC_LUFS, JOIN = -20, 0.03
# A tune's own quiet places are lifted and its loud ones held, slowly: under the game's sounds a passage 10 dB down is not heard at all, as if
# the music had gone. `share` of the way to its usual loudness, by no more than `up` and `down` dB, looked at over `over` s; from `rest` s
# before its end it falls as it was played
RIDE = {"share": 0.65, "up": 8, "down": 6, "over": 3.0, "rest": 2.6}


def ff(*args: str, data: bytes | None = None) -> bytes:
    return subprocess.run(["ffmpeg", "-v", "error", "-y", *args], input=data, capture_output=True, check=True).stdout


def read(path: Path, start: float, length: float) -> np.ndarray:
    raw = ff("-ss", f"{start:.4f}", "-t", f"{length:.4f}", "-i", str(path), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-")
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def high(x: np.ndarray, hz: float) -> np.ndarray:
    """Everything over `hz` (a gentle slope below it)."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x, axis=0) * (1 / np.sqrt(1 + (hz / np.maximum(f, 1)) ** 6))[:, None], len(x), axis=0)


def thin(x: np.ndarray) -> np.ndarray:
    """The booms are taken down: a phone does not play them, and they would eat the room the rest needs."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    low = 10 ** (LOWS / 20)
    return np.fft.irfft(np.fft.rfft(x, axis=0) * (low + (1 - low) / (1 + (LOWS_HZ / np.maximum(f, 1)) ** 4))[:, None], len(x), axis=0)


def heard(x: np.ndarray) -> float:
    p = (high(x, 500) ** 2).mean(1)
    w = min(SR // 20, len(p))
    return 10 * np.log10(np.convolve(p, np.ones(w) / w, "same").max() + 1e-12)


def fades(x: np.ndarray, up: float, down: float) -> np.ndarray:
    a, b = max(1, int(up * SR)), max(1, int(down * SR))
    x = x.copy()
    x[:a] *= np.sin(np.linspace(0, np.pi / 2, a))[:, None] ** 2
    x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b))[:, None] ** 2
    return x


def cut(packs: Path, c: Cut) -> tuple[np.ndarray, float]:
    folder, name, hit, before, after, db = c[:6]
    x = read(next((packs / folder).glob(name + "_B00M_*.wav")), (hit - before) / 1000, (before + after) / 1000)
    x = thin(high(x, 90))
    x = fades(x, min(before / 1000 * 0.5, 0.06), after / 1000 * 0.6)
    return x * 10 ** ((db - heard(x)) / 20), before / 1000


def hall(x: np.ndarray, db: float) -> np.ndarray:
    """A short warm echo behind the sound, made here: noise that dies away, different in each ear."""
    n = int(HALL_S * SR)
    t = np.arange(n) / SR
    echo = np.random.default_rng(7).standard_normal((n, 2)) * np.exp(-t / 0.11)[:, None]
    echo = high(echo, 350)
    f = np.fft.rfftfreq(n, 1 / SR)
    echo = np.fft.irfft(np.fft.rfft(echo, axis=0) / np.sqrt(1 + (f / 5200) ** 4)[:, None], n, axis=0)
    echo[: int(0.012 * SR)] = 0
    m = len(x) + n
    wet = np.fft.irfft(np.fft.rfft(x, m, axis=0) * np.fft.rfft(echo, m, axis=0), m, axis=0)
    wet *= 10 ** ((heard(x) + db - heard(wet)) / 20)
    wet[: len(x)] += x
    return fades(wet, 0.0005, HALL_S * 0.6)


def effect(packs: Path, cuts: list[Cut], echo: float | None) -> tuple[np.ndarray, float]:
    # each with its own hit moved: a flight comes before the blow
    parts = [(x, h - (c[6] / 1000 if len(c) > 6 else 0)) for c in cuts for x, h in [cut(packs, c)]]
    hit = max(h for _, h in parts)
    n = max(int((hit - h) * SR) + len(x) for x, h in parts)
    out = np.zeros((n, 2))
    for x, h in parts:
        a = int((hit - h) * SR)
        out[a : a + len(x)] += x
    if echo is not None:
        out = hall(out, echo)
    # (a soft limit: one peak must not make all of a big sound quieter than a small one)
    return np.tanh(out / 0.7) * 0.7, hit


def loop(packs: Path, w: tuple[str, str, float, float, float]) -> np.ndarray:
    """A loop: its end runs into its start by itself (what follows the end is mixed over the start)."""
    folder, name, start, length, db = w
    x = high(read(next((packs / folder).glob(name + "_B00M_*.wav")), start, length + LOOP_MIX), 150)
    n, m = int(length * SR), int(LOOP_MIX * SR)
    t = np.linspace(0, np.pi / 2, m)[:, None]
    out = x[:n].copy()
    out[:m] = out[:m] * np.sin(t) + x[n : n + m] * np.cos(t)
    out *= 10 ** ((db - heard(out)) / 20)
    return out * min(1.0, 0.89 / np.abs(out).max())


def write(x: np.ndarray, name: str) -> None:
    raw = x.astype(np.float32).tobytes()
    src = ["-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-map_metadata", "-1"]
    ff(*src, "-c:a", "libopus", "-b:a", "96k", "-fflags", "+bitexact", str(OUT / f"{name}.ogg"), data=raw)
    ff(*src, "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-fflags", "+bitexact", str(OUT / f"{name}.m4a"), data=raw)


# Four reels: a latch, a pawl, a felt-lined brake and the weight of the whole frame.
REELS = {
    "clutch": [(UI, "UIClick_CLICK-Chunky Monkey", 322, 12, 180, -17), (UI, "UIClick_CLICK-Shutter Pop", 258, 12, 250, -21, 32), (WISP, "DSGNWhsh_WHOOSH NEUTRAL-Boomerang", 610, 14, 360, -22, 48)],
    "tooth": [(UI, "UIClick_CLICK-Woody", 117, 9, 85, -22), (UI, "UIMisc_MATCH-Tiny Tick", 292, 8, 80, -27, 11)],
    "brake": [(UI, "UIClick_CLICK-Woody", 1732, 12, 155, -17), (UI, "UIMisc_MATCH-Align", 5275, 12, 140, -21, 16)],
    "frame": [(UI, "UIMisc_MATCH-Building Blocks", 2715, 14, 225, -16), (UI, "UIClick_CLICK-Shutter Pop", 1543, 12, 185, -21, 26), (WISP, "MAGMisc_IMPACT NEUTRAL-Hidden Path", 4415, 16, 330, -19)],
    "facet": [(UI, "UIMisc_MATCH-Crystal Drop", 103, 12, 345, -21), (UI, "UIMisc_MATCH-Pair Ping", 118, 10, 235, -24, 28)],
    "line": [(UI, "UIMisc_MATCH-Heads or Tails", 248, 14, 490, -17), (WISP, "MAGSpel_CAST LIGHT-Enchanto", 12960, 14, 640, -18), (UI, "UIMisc_MATCH-Crystal Drop", 2698, 12, 430, -22, 84)],
}


def cylinders(packs: Path) -> np.ndarray:
    """A stereo revolution bed. Staggered teeth over air, with a different accent on each shaft."""
    x = loop(packs, (*WIND[:3], 1.6, -29))
    # Keep the colour and stereo phase of the air, but spread its one loud gust
    # around the loop. At full speed a repeated gust would mark every second.
    spectrum = np.fft.rfft(x, axis=0)
    phase = np.random.default_rng(25).uniform(-np.pi, np.pi, (len(spectrum) - 2, 1))
    spectrum[1:-1] *= np.exp(1j * phase)
    x = np.fft.irfft(spectrum, len(x), axis=0)
    for j, hit in enumerate((117, 1732, 3172, 4567)):
        tick, _ = cut(packs, (UI, "UIClick_CLICK-Woody", hit, 5, 58, -29))
        tick *= [1 - j / 5, 0.4 + j / 5]
        for i in range(40):
            a = round(SR * (i * 0.04 + j * 0.009))
            idx = (a + np.arange(len(tick))) % len(x)
            x[idx] += tick * (1 if i % 5 == j else 0.52)
    return x * 10 ** ((-23 - heard(x)) / 20)


def studio_cuts(studio: Path, put) -> None:
    """Original stereo foley takes and reward cues. Time marks below in ms."""
    def sample(key, start, length, level, attack=0.001, tail=0.025):
        x = read(studio / (key + ".wav"), start / 1000, length / 1000)
        x = fades(high(x, 85), attack, tail)
        return x * min(10 ** ((level - heard(x)) / 20), 0.71 / np.abs(x).max())

    def layer(base, extra, delay):
        k = round(delay * SR / 1000)
        x = np.zeros((max(len(base), k + len(extra)), 2))
        x[:len(base)] = base
        x[k:k + len(extra)] += extra
        return np.tanh(x / 0.84) * 0.84

    def room(x):
        # The same early reflections as the chest, stopped well before the next button.
        return fades(hall(x, -24)[:len(x) + int(SR * 0.064)], 0.0006, 0.032)

    # Separate performances, with a weaker return stroke. The long one belongs to the final peg.
    for i, at in enumerate((175, 337, 1661, 3185, 4450)):
        peg = sample("pawl", at - 6, 101, -22, tail=0.032)
        knock = sample("pawl", (337, 1661, 3185, 4450, 175)[i] - 5, 59, -33)
        put(f"tongue{i}", layer(peg, knock, 28 + i * 3), 0.006)
    for i, at in enumerate((645, 1660, 2852, 4078)):
        glass = sample("glass", at - 9, 248, -23, tail=0.11)
        base = sample("pawl", (337, 1661, 3185, 4450)[i] - 8, 97, -25)
        put(f"gem{i}", room(layer(layer(base, glass, 3), sample("latch", 668, 77, -33), 32 + 4 * i)), 0.008)
    for i, at in enumerate((676, 4042, 4293)):
        click = sample("latch", at - 8, 187, -18.5)
        body = sample("pawl", (175, 1661, 337)[i] - 5, 114, -23)
        put(f"latch{i}", room(layer(body, click, 13 + 5 * i)), 0.005)
    for i, at in enumerate((1083, 3013)):
        card = sample("paper", at - 13, 188, -23) * (1 if i == 0 else 0.55)
        put(f"card{i}", card, 0.013)

    # A slow flex of wood under the moving latch, lined with paper.
    flex = sample("paper", 2998, 380, -30, tail=0.17)
    catch = sample("latch", 4034, 292, -24, tail=0.1)
    put("hinge", room(layer(flex, catch, 57)), 0.013)
    # Soft, folded cloth for the hats. No metal or glass until the wand lands.
    cloth = sample("paper", 1070, 156, -26, tail=0.08)
    put("felt", room(layer(cloth, sample("pawl", 331, 68, -32), 4)), 0.01)
    # Low diffuse reflections for the secret room, excited by glass and paper.
    air = sample("paper", 3000, 1250, -36, attack=0.19, tail=0.52)
    ring = sample("glass", 1650, 880, -35, attack=0.09, tail=0.44)
    put("glow", hall(layer(air, ring, 125), -12), 0)

    # Leave the cadence intact. Remove only silence, then roll off the tail into the gap.
    for i, (key, length, db) in enumerate((
        ("tiny", 1080, -22), ("gift", 1420, -23), ("large", 2260, -17),
        ("grand", 3460, -18), ("jackpot", 5150, -17),
    )):
        x = sample(key, 0, length, db, attack=0.004, tail=length / 5000)
        # Narrow only the very wide finales. Preserve centre energy on a mono phone.
        if i >= 3:
            x = 0.8 * x + 0.2 * x.mean(axis=1, keepdims=True)
        put(f"award{i}", x, 0)

    # Four separate loops: neither the teeth nor the low bearing follow the paper exactly.
    paper = read(studio / "reel.wav", 0.38, 4.3)
    def circle(key, source, duration, level):
        n, m = round(SR * duration), round(SR * 0.16)
        x = source[:n].copy()
        a = np.linspace(0, np.pi / 2, m)[:, None]
        x[:m] = x[:m] * np.sin(a) + source[n:n+m] * np.cos(a)
        x *= min(10 ** ((level - heard(x)) / 20), 0.58 / np.abs(x).max())
        put_loop(key, x, put)

    circle("ribbon", high(paper, 1900), 1.81, -27)
    circle("axle", high(paper, 165) - high(paper, 1250), 2.17, -28)
    circle("gear", high(paper, 600) - high(paper, 3200), 1.47, -28)
    # Extract bearing noise without the repetitive shutter pulse.
    bed = high(paper, 105) - high(paper, 610)
    spectrum = np.fft.rfft(bed, axis=0)
    spectrum[1:-1] *= np.exp(1j * np.random.default_rng(32).uniform(-np.pi, np.pi, (len(spectrum)-2, 1)))
    circle("motor", np.fft.irfft(spectrum, len(bed), axis=0), 1.93, -34)


def put_loop(name, x, put):
    pad = SR // 10
    put(name, np.vstack([x[-pad:], x, x[:pad]]), 0, pad)


def pack(packs: Path, studio: Path) -> dict:
    """One file of all the effects, and where each of its sounds stands in it: [from s, length s, its hit s after its start]."""
    out, at, places = [np.zeros((int(FIRST * SR), 2))], FIRST, {}
    out[0][int(MARK * SR) : int(MARK * SR) + 48] = 0.8

    def put(key: str, x: np.ndarray, hit: float, pad: int = 0) -> None:
        nonlocal at
        places[key] = [round(at + pad / SR, 4), round((len(x) - 2 * pad) / SR, 4), round(hit, 4)]
        n = int(round((at + len(x) / SR + GAP) * SR)) - int(round(at * SR))
        out.append(np.vstack([x, np.zeros((n - len(x), 2))]))
        at += len(x) / SR + GAP

    for key, cuts in EFFECTS.items():
        x, hit = effect(packs, cuts, HALL.get(key))
        # Ease the repeated counter and the brightest bursts around 3 kHz.
        cut_db = {"count": 3, "blast": 3, "chest": 2, "stage2": 2, "turbo": 2, "win3": 1.5}.get(key)
        if cut_db:
            band = high(x, 1900) - high(x, 5100)
            x -= (1 - 10 ** (-cut_db / 20)) * band
        put(key, x, hit)
    # Four different takes of each button, used in changing order rather than pitch shifting one attack.
    for i, (soft, deep, catch, click) in enumerate(zip(
        (249, 1823, 3354, 4591), (103, 1414, 2741, 4060),
        (212, 1554, 2862, 4073), (215, 1555, 2954, 4319),
    )):
        put(f"soft{i}", *effect(packs, [
            (UI, "UIClick_CLICK-Playful", soft, 8, 112, -25),
            (UI, "UIClick_CLICK-Classic", catch, 7, 76, -30, 8),
        ], None))
        put(f"velvet{i}", *effect(packs, [
            (UI, "UIClick_CLICK-Plop Star", deep, 8, 156, -24),
            (UI, "UIClick_CLICK-Tacky", click, 7, 86, -31, 11),
        ], None))
    put_loop("wind", loop(packs, WIND), put)
    for key, cuts in REELS.items():
        put(key, *effect(packs, cuts, {"frame": -21, "line": -17}.get(key)))
    put_loop("roll", cylinders(packs), put)
    studio_cuts(studio, put)
    write(np.vstack(out), "effects")
    return places


def ride(x: np.ndarray) -> np.ndarray:
    """The gain that keeps a tune at its usual loudness, as a phone plays it."""
    step, p = SR // 20, (high(x, 500) ** 2).mean(1)
    p = p[: len(p) // step * step].reshape(-1, step).mean(1)
    w = np.hanning(int(RIDE["over"] * 20) + 2)[1:-1]
    level = 10 * np.log10(np.convolve(p, w, "same") / np.convolve(np.ones(len(p)), w, "same") + 1e-9)
    g = np.clip((np.median(level) - level) * RIDE["share"], -RIDE["down"], RIDE["up"])
    end = len(g) - int(RIDE["rest"] * 20)
    g[end:] = g[end]
    g = np.convolve(np.pad(g, len(w) // 2, "edge"), w / w.sum(), "same")[len(w) // 2 :][: len(g)]
    return 10 ** (np.interp(np.arange(len(x)) / step - 0.5, np.arange(len(g)), g) / 20)


def tune(folder: Path, name: str) -> None:
    file, pieces, fade, lows, *more = TUNES[name]
    n, x = int(JOIN * SR), np.zeros((0, 2))
    for a, b in pieces:
        # (the piece before is read `JOIN` s longer, and goes over into this one on the strike)
        y = read(folder / f"{file}.mp3", a, b - a + (JOIN if (a, b) != pieces[-1] else 0))
        if len(x):
            t = np.linspace(0, np.pi / 2, n)[:, None]
            y[:n] = x[-n:] * np.cos(t) ** 2 + y[:n] * np.sin(t) ** 2
            x = x[:-n]
        x = np.vstack([x, y])
    x = fades(x * ride(x)[:, None], 0.005, fade)
    raw, src = x.astype(np.float32).tobytes(), ["-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-"]
    shelf = f"bass=g={lows}:f=350:w=0.5"
    said = subprocess.run(["ffmpeg", "-hide_banner", *src, "-af", f"{shelf},loudnorm=I={MUSIC_LUFS}:TP=-2:LRA=20:print_format=json", "-f", "null", "-"], input=raw, capture_output=True, check=True).stderr.decode(errors="replace")
    m = json.JSONDecoder().raw_decode(said[said.rindex("{") :])[0]
    gain = min(MUSIC_LUFS - float(m["input_i"]), -1 - float(m["input_tp"]))
    more_db = f",volume={more[0]}dB,alimiter=limit=0.89:level=false" if more else ""
    common = ["-af", f"{shelf},volume={gain:.2f}dB{more_db}", "-ar", str(SR), "-ac", "2", "-map_metadata", "-1", "-vn", "-fflags", "+bitexact"]
    ff(*src, *common, "-c:a", "libopus", "-b:a", "64k", str(OUT / f"{name}.ogg"), data=raw)
    ff(*src, *common, "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", str(OUT / f"{name}.m4a"), data=raw)
    print(f"{name}: {len(x) / SR:.1f} s, {m['input_i']} LUFS, {gain:+.1f} dB")


def main() -> None:
    global OUT
    p = argparse.ArgumentParser()
    p.add_argument("--packs", type=Path)
    p.add_argument("--music", type=Path)
    p.add_argument("--studio", type=Path)
    p.add_argument("--whole", type=Path, required=True)
    p.add_argument("--only", choices=("effects", "music", "effects,music", "music,effects"), default="effects,music")
    a = p.parse_args()
    only = a.only.split(",")
    OUT = a.whole
    if "effects" in only and not a.packs:
        p.error("building effects requires --packs")
    if "music" in only and not a.music:
        p.error("building music requires --music")
    if a.only == "music" and not all((OUT / name).is_file() for name in ("effects.ogg", "effects.m4a")):
        p.error("--only music requires effects.ogg and effects.m4a in --whole for the timing marks")
    OUT.mkdir(parents=True, exist_ok=True)
    places = OUT / "places.json"
    with ThreadPoolExecutor(4) as ex:
        effects = ex.submit(pack, a.packs, a.studio or a.packs / "Studio") if "effects" in only else None
        tunes = [ex.submit(tune, a.music, t) for t in TUNES] if "music" in only else []
        if effects:
            places.write_text(json.dumps(effects.result(), indent=1) + "\n", newline="\n")
        for t in tunes:
            t.result()
    for f in sorted(OUT.iterdir()):
        print(f"{f.name:28} {f.stat().st_size / 1024:7.0f} KiB")
    subprocess.run([sys.executable, Path(__file__).with_name("cut-sound.py"), OUT, "--only", a.only], check=True)


if __name__ == "__main__":
    main()
