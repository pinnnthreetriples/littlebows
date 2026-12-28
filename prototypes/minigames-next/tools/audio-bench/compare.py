"""Two sets of the bench's recordings side by side (docs/AUDIO-BENCHMARK.md): the null test and what the ear would notice.

  uv run --no-project --with numpy python tools/audio-bench/compare.py <recordings/before> <recordings/after> [--json out.json] [--only wheel,reels]

null: the loudest 10 ms and the whole of (after - before), dB under full scale; under: the same against the sound itself there.
shift: how far the attacks moved, ms. bands: how the loudness of each part of the spectrum changed, dB. clicks: jumps of a sample that
only one of the two has; lone: single samples that differ among ones that do not. LUFS by ffmpeg's ebur128.
"""

import argparse
import json
import re
import struct
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

BANDS = [(20, 120), (120, 500), (500, 2000), (2000, 6000), (6000, 12000), (12000, 20000)]


def read(p: Path) -> tuple[int, np.ndarray]:
    """The runner writes a 44-byte WAV header, stereo IEEE float, then interleaved samples."""
    data = p.read_bytes()
    kind, channels, rate, _, _, width, chunk, size = struct.unpack_from("<HHIIHH4sI", data, 20)
    if data[:4] != b"RIFF" or data[8:16] != b"WAVEfmt " or (kind, channels, width, chunk, size) != (3, 2, 32, b"data", len(data) - 44):
        raise ValueError(f"{p}: expected a complete stereo float WAV from run.mjs")
    return rate, np.frombuffer(data, "<f4", offset=44).reshape(-1, 2)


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
    def find(k: str) -> float | None:
        m = re.search(k + r":\s+(-?[\d.]+|-inf)", end)
        return float(m[1]) if m and m[1] != "-inf" else None

    return {"lufs": find("I"), "lra": find("LRA"), "truePeak": find("Peak")}


def spectrum(x: np.ndarray, rate: int) -> list[float]:
    n, total = 8192, np.zeros(4097)
    w = np.hanning(n)[:, None]
    for i in range(0, len(x) - n, n // 2):
        total += (np.abs(np.fft.rfft(x[i : i + n] * w, axis=0)) ** 2).sum(1)
    f = np.fft.rfftfreq(n, 1 / rate)
    return [10 * np.log10(total[(f >= a) & (f < b)].sum() + 1e-12) for a, b in BANDS]


def attacks(x: np.ndarray, rate: int) -> list[int]:
    """Where the sound jumps up: 1 ms steps, 12 dB over the 8 ms before and not in the hush."""
    step = round(rate / 1000)
    e = frames(x, step)
    out: list[int] = []
    for i in range(8, len(e)):
        if e[i] > 0.02 and e[i] > 4 * e[i - 8 : i].mean() and (not out or i - out[-1] > 30):
            out.append(i)
    return out


def shift(a: np.ndarray, b: np.ndarray, rate: int, marks: list[int]) -> float | None:
    """The largest move of an attack, ms: the lag at which the 40 ms around it fit best."""
    worst, m = None, round(rate * 0.010)
    for i in marks[:200]:
        s = i * round(rate / 1000) - round(rate * 0.005)
        end = s + round(rate * 0.040)
        if s < m or end + m > len(a):
            continue
        x, y = a[s:end].sum(1), b[s - m : end + m].sum(1)
        c = np.correlate(y, x, "valid")
        worst = max(worst or 0, abs(int(np.argmax(c)) - m) * 1000 / rate)
    return round(worst, 3) if worst is not None else None


def lone(d: np.ndarray) -> int:
    """Samples where the two differ and their neighbours do not: a click too soft for `clicks`, yet heard over quiet music."""
    x = np.abs(d).max(1)
    near = np.maximum.reduce([np.roll(x, k) for k in (-4, -3, -2, 2, 3, 4)])
    return int(((x > 1e-3) & (x > 8 * near)).sum())


def one(pa: Path, pb: Path, delay_ms: float = 0) -> dict:
    rate, a = read(pa)
    other, b = read(pb)
    if rate != other or len(a) != len(b):
        raise ValueError(f"{pa}, {pb}: recordings must have identical sample rates and lengths")
    # Only the pure music has a known fixed start offset (playback.music.soon).
    # Leave the original WAVs and their integrated loudness readings intact.
    if delay_ms:
        if pa.stem not in ("idle", "tunes") or not 0 < delay_ms < 100:
            raise ValueError("Only use a documented start delay on idle or tunes")
        lag = round(rate * delay_ms / 1000)
        a, b = a[:-lag], b[lag:]
    d = b - a
    window = round(rate / 100)
    marks = attacks(a, rate)
    e, s = frames(d, window), frames(a, window)
    k = int(np.argmax(e))

    def jump(x: np.ndarray) -> np.ndarray:
        return np.abs(np.diff(x, n=2, axis=0)).max(1)

    def side(x: np.ndarray) -> float:
        return db(rms(x[:, 0])) - db(rms(x[:, 1]))

    ja, jb = jump(a), jump(b)
    flags = np.flatnonzero((jb > 0.12) & (jb > 4 * np.maximum(ja, 1e-4))) + 1
    envelope = np.abs(frames(a, window) - frames(b, window))
    la, lb = loudness(pa), loudness(pb)
    sa, sb = spectrum(a, rate), spectrum(b, rate)
    return {
        "delayMs": delay_ms,
        "envelopeMaxDbFS": db(envelope.max()),
        "clipped": [int((np.abs(x) >= 1).sum()) for x in (a, b)],
        "rate": rate, "seconds": round(len(a) / rate, 2),
        "null": {"peak": db(np.abs(d).max()), "worst10ms": db(e[k]), "at": round(k / 100, 2), "underThere": round(db(s[k]) - db(e[k]), 1), "rms": db(rms(d)), "under": round(db(rms(a)) - db(rms(d)), 1)},
        "before": {"peak": db(np.abs(a).max()), "rms": db(rms(a)), "balance": round(side(a), 2), **la},
        "after": {"peak": db(np.abs(b).max()), "rms": db(rms(b)), "balance": round(side(b), 2), **lb},
        "bands": [round(float(y - x), 2) for x, y in zip(sa, sb)],
        "lone": lone(d),
        "attacks": [len(marks), len(attacks(b, rate))],
        "shift": shift(a, b, rate, marks),
        "clicks": len(flags),
        "inspectSeconds": [round(float(i) / rate, 6) for i in flags[:10]],
        "silent": [round(float((frames(x, window) < 1e-4).sum()) / 100, 2) for x in (a, b)],
    }


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("before", type=Path)
    p.add_argument("after", type=Path)
    p.add_argument("--json", type=Path)
    p.add_argument("--only", default="")
    p.add_argument("--music-delay-ms", type=float, default=0)
    p.add_argument("--jobs", type=int, default=1)
    o = p.parse_args()
    names = [f.name for f in sorted(o.before.glob("*.wav")) if (o.after / f.name).exists() and (not o.only or f.stem in o.only.split(","))]
    missing = set(o.only.split(",")) - {Path(n).stem for n in names} if o.only else set()
    if not names or missing:
        p.error(f"No matching recordings for {sorted(missing) or 'the selected directories'}")
    with ThreadPoolExecutor(o.jobs) as ex:
        out = dict(zip((Path(n).stem for n in names), ex.map(lambda n: one(o.before / n, o.after / n, o.music_delay_ms), names)))
    for k, r in out.items():
        print(f"{k:12} null peak {r['null']['peak']:7} worst {r['null']['worst10ms']:7} at {r['null']['at']:6}s ({r['null']['underThere']:5} dB under) rms -{r['null']['under']:5} | "
              f"RMS {r['before']['rms']:6}>{r['after']['rms']:6} LUFS {r['before']['lufs']}>{r['after']['lufs']} peak {r['before']['peak']}>{r['after']['peak']} | shift {r['shift']} ms attacks {r['attacks']} clicks {r['clicks']} lone {r['lone']} bands {r['bands']}")
    if o.json:
        o.json.parent.mkdir(parents=True, exist_ok=True)
        o.json.write_text(json.dumps(out, indent=1) + "\n", newline="\n")


if __name__ == "__main__":
    main()
