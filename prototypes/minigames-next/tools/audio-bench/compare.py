"""Two sets of the bench's recordings side by side (docs/AUDIO-BENCHMARK.md): the null test and what the ear would notice.

  uv run --no-project --with numpy python tools/audio-bench/compare.py <recordings/before> <recordings/after> [--json out.json] [--only wheel,reels]

null: the loudest 10 ms and the whole of (after - before), dB under full scale; under: the same against the sound itself there.
shift: how far the attacks moved, ms. bands: how the loudness of each part of the spectrum changed, dB. clicks: jumps of a sample that
only one of the two has. LUFS by ffmpeg's ebur128.
"""

import argparse
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

SR = 48000
BANDS = [(20, 120), (120, 500), (500, 2000), (2000, 6000), (6000, 12000), (12000, 20000)]


def read(p: Path) -> np.ndarray:
    return np.frombuffer(p.read_bytes()[44:], np.float32).reshape(-1, 2)


def db(x: float) -> float:
    return round(float(20 * np.log10(max(x, 1e-10))), 2)


def rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(x.astype(np.float64) ** 2))) if x.size else 0.0


def frames(x: np.ndarray, n: int) -> np.ndarray:
    """RMS of every `n` samples, both sides together."""
    k = len(x) // n
    return np.sqrt((x[: k * n] ** 2).reshape(k, -1).mean(1))


def loudness(p: Path) -> dict:
    said = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(p), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True, errors="replace").stderr
    end = said[said.rindex("Summary:") :]
    find = lambda k: float(m[1]) if (m := re.search(k + r":\s+(-?[\d.]+|-inf)", end)) else None  # noqa: E731
    return {"lufs": find("I"), "lra": find("LRA"), "truePeak": find("Peak")}


def spectrum(x: np.ndarray) -> list[float]:
    n, total = 8192, np.zeros(4097)
    w = np.hanning(n)[:, None]
    for i in range(0, len(x) - n, n // 2):
        total += (np.abs(np.fft.rfft(x[i : i + n] * w, axis=0)) ** 2).sum(1)
    f = np.fft.rfftfreq(n, 1 / SR)
    return [10 * np.log10(total[(f >= a) & (f < b)].sum() + 1e-12) for a, b in BANDS]


def attacks(x: np.ndarray) -> list[int]:
    """Where the sound jumps up: 1 ms steps, 12 dB over the 8 ms before and not in the hush."""
    e = frames(x, 48)
    out: list[int] = []
    for i in range(8, len(e)):
        if e[i] > 0.02 and e[i] > 4 * e[i - 8 : i].mean() and (not out or i - out[-1] > 30):
            out.append(i)
    return out


def shift(a: np.ndarray, b: np.ndarray) -> float:
    """The largest move of an attack, ms: the lag at which the 40 ms around it fit best."""
    worst, m = 0.0, 480
    for i in attacks(a)[:200]:
        s = i * 48 - 240
        if s < m or s + 1920 + m > len(a):
            continue
        x, y = a[s : s + 1920].sum(1), b[s - m : s + 1920 + m].sum(1)
        c = np.correlate(y, x, "valid")
        worst = max(worst, abs(int(np.argmax(c)) - m) / 48)
    return round(worst, 3)


def one(pa: Path, pb: Path) -> dict:
    a, b = read(pa), read(pb)
    n = min(len(a), len(b))
    a, b = a[:n], b[:n]
    d = b - a
    e, s = frames(d, 480), frames(a, 480)
    k = int(np.argmax(e))
    jump = lambda x: np.abs(np.diff(x, n=2, axis=0)).max(1)  # noqa: E731
    ja, jb = jump(a), jump(b)
    side = lambda x: db(rms(x[:, 0])) - db(rms(x[:, 1]))  # noqa: E731
    la, lb = loudness(pa), loudness(pb)
    sa, sb = spectrum(a), spectrum(b)
    return {
        "seconds": round(n / SR, 2),
        "null": {"peak": db(np.abs(d).max()), "worst10ms": db(e[k]), "at": round(k / 100, 2), "underThere": round(db(s[k]) - db(e[k]), 1), "rms": db(rms(d)), "under": round(db(rms(a)) - db(rms(d)), 1)},
        "before": {"peak": db(np.abs(a).max()), "rms": db(rms(a)), "balance": round(side(a), 2), **la},
        "after": {"peak": db(np.abs(b).max()), "rms": db(rms(b)), "balance": round(side(b), 2), **lb},
        "bands": [round(float(y - x), 2) for x, y in zip(sa, sb)],
        "attacks": [len(attacks(a)), len(attacks(b))],
        "shift": shift(a, b),
        "clicks": int(((jb > 0.12) & (jb > 4 * np.maximum(ja, 1e-4))).sum()),
        "silent": [round(float((frames(x, 480) < 1e-4).sum()) / 100, 2) for x in (a, b)],
    }


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("before", type=Path)
    p.add_argument("after", type=Path)
    p.add_argument("--json", type=Path)
    p.add_argument("--only", default="")
    p.add_argument("--jobs", type=int, default=1)
    o = p.parse_args()
    names = [f.name for f in sorted(o.before.glob("*.wav")) if (o.after / f.name).exists() and (not o.only or f.stem in o.only.split(","))]
    with ThreadPoolExecutor(o.jobs) as ex:
        out = dict(zip((Path(n).stem for n in names), ex.map(lambda n: one(o.before / n, o.after / n), names)))
    for k, r in out.items():
        print(f"{k:12} null peak {r['null']['peak']:7} worst {r['null']['worst10ms']:7} at {r['null']['at']:6}s ({r['null']['underThere']:5} dB under) rms -{r['null']['under']:5} | "
              f"RMS {r['before']['rms']:6}>{r['after']['rms']:6} LUFS {r['before']['lufs']}>{r['after']['lufs']} peak {r['before']['peak']}>{r['after']['peak']} | shift {r['shift']} ms attacks {r['attacks']} clicks {r['clicks']} bands {r['bands']}")
    if o.json:
        o.json.parent.mkdir(parents=True, exist_ok=True)
        o.json.write_text(json.dumps(out, indent=1) + "\n", newline="\n")


if __name__ == "__main__":
    main()
