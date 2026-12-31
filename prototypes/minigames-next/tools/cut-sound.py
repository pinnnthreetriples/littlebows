"""Cuts the whole files of tools/build-sound.py into what the game loads: nothing is encoded again, whole packets are copied.

  uv run --no-project --with numpy python tools/cut-sound.py <folder with effects.ogg/.m4a, the tunes and places.json> [--only effects,music] [--check]

Why: a decoded second takes 375 KiB. The bank whole took 29 MiB on every screen and a tune up to 36, two of them as one gave way to the next.
 - effects: one file for each part of src/audio/parts.json (what is played together), with src/audio/places.json saying where each sound is.
 - a tune: one file of pieces of SEG s, each a whole small file by itself, one after another; src/audio/tunes.json has their bytes. A piece
   begins PRE s early: a decoder started in the middle needs that long to give the same samples (Opus at 0.08 s is still 22 dB under
   the sound, at 0.32 s 88 dB; measured 2026-12-26). The next piece begins under the end of the one before (src/audio/tunes.ts).
Every file and every piece starts with the first packets of the bank, which hold its mark: from it the game counts, whatever a decoder adds
(but an Opus tune's first piece: it is as the tune began).
`--check` decodes everything again and compares it with the whole files.
"""

import argparse
import json
import struct
import subprocess
from pathlib import Path

import numpy as np

SR = 48000
AUDIO = Path(__file__).resolve().parent.parent / "src" / "audio"
OUT = AUDIO / "files"
# samples in a packet, packets of the head (its mark is at 0.05 s), packets before a sound that begins after a hush, and after its end
OPUS, AAC = 960, 1024
HEAD = {OPUS: 11, AAC: 10}
LEAD, REST = 2, 2
LOOP_PAD = 0.1
SEG, PRE = 8.0, 0.32
TUNES = json.loads(Path(__file__).with_name("soundtrack.json").read_text())


def ff(*args: str, data: bytes | None = None) -> bytes:
    return subprocess.run(["ffmpeg", "-v", "error", *args], input=data, capture_output=True, check=True).stdout


def crc_table() -> list[int]:
    out = []
    for i in range(256):
        r = i << 24
        for _ in range(8):
            r = ((r << 1) ^ 0x04C11DB7 if r & 0x80000000 else r << 1) & 0xFFFFFFFF
        out.append(r)
    return out


CRC = crc_table()


class Opus:
    """An .ogg: its head pages and its packets of 20 ms."""

    step, ext = OPUS, "ogg"

    def __init__(self, path: Path) -> None:
        d, p, cur, packets = path.read_bytes(), 0, b"", []
        while p < len(d):
            if d[p : p + 4] != b"OggS":
                raise ValueError(f"{path}: not a page at {p}")
            n = d[p + 26]
            q = p + 27 + n
            self.end = struct.unpack("<q", d[p + 6 : p + 14])[0]
            for s in d[p + 27 : q]:
                cur += d[q : q + s]
                q += s
                if s < 255:
                    packets.append(cur)
                    cur = b""
            p = q
        self.head, self.packets = packets[0], packets[2:]
        self.early = struct.unpack("<H", self.head[10:12])[0]  # (decoded and thrown away: sample n is n + early into the packets)
        if any(x[0] >> 3 != 31 or x[0] & 3 for x in self.packets):
            raise ValueError(f"{path}: a packet that is not 20 ms of one frame")

    def file(self, packets: list[bytes]) -> bytes:
        tags = b"OpusTags" + struct.pack("<I", 2) + b"lb" + struct.pack("<I", 0)
        out = [self.page([self.head], 0, 2, 0), self.page([tags], 0, 0, 1)]
        for i in range(0, len(packets), 50):
            some = packets[i : i + 50]
            out.append(self.page(some, (i + len(some)) * OPUS, 4 if i + 50 >= len(packets) else 0, len(out)))
        return b"".join(out)

    @staticmethod
    def page(packets: list[bytes], at: int, flags: int, n: int) -> bytes:
        lace = b"".join(b"\xff" * (len(x) // 255) + bytes([len(x) % 255]) for x in packets)
        if len(lace) > 255:
            raise ValueError("a page too long")
        b = bytearray(b"OggS\0" + bytes([flags]) + struct.pack("<qIII", at, 1, n, 0) + bytes([len(lace)]) + lace + b"".join(packets))
        c = 0
        for x in b:
            c = ((c << 8) & 0xFFFFFFFF) ^ CRC[(c >> 24) ^ x]
        b[22:26] = struct.pack("<I", c)
        return bytes(b)


class Aac:
    """An .m4a: its access units, each with a head of its own (ADTS)."""

    step, ext, early = AAC, "m4a", AAC

    def __init__(self, path: Path) -> None:
        d, p, self.packets = ff("-i", str(path), "-c", "copy", "-f", "adts", "-"), 0, []
        while p < len(d):
            n = ((d[p + 3] & 3) << 11) | (d[p + 4] << 3) | (d[p + 5] >> 5)
            self.packets.append(d[p : p + n])
            p += n

    def file(self, packets: list[bytes]) -> bytes:
        tmp = OUT / "cut.tmp.m4a"
        ff("-y", "-f", "aac", "-i", "-", "-c", "copy", "-map_metadata", "-1", "-movflags", "+faststart", "-fflags", "+bitexact", str(tmp), data=b"".join(packets))
        out = tmp.read_bytes()
        tmp.unlink()
        return out


def runs(names: list[str], places: dict, loops: list[str], c: Opus | Aac) -> tuple[list[bytes], dict[str, float]]:
    """The packets of one part, and where each of its sounds begins in it, s."""
    head = HEAD[c.step]
    out, at, had = c.packets[:head], {}, 0
    for name in sorted(names, key=lambda k: places[k][0]):
        start, length = places[name][:2]
        pad = LOOP_PAD if name in loops else 0
        a = int(((start - pad) * SR + c.early) // c.step) - LEAD
        b = int(((start + length + pad) * SR + c.early) // c.step) + 1 + REST
        a = max(a, head, had)  # (a neighbour in the whole file: the run goes on)
        at[name] = start + (len(out) - a) * c.step / SR
        out = out + c.packets[a:b]
        had = b
    return out, at


def effects(whole: Path) -> None:
    places = json.loads((whole / "places.json").read_text())
    parts = json.loads((AUDIO / "parts.json").read_text())
    loops = [k for k in places if places[k][2] == 0 and k in ("wind", "roll", "ribbon", "axle", "gear", "motor")]
    told = sorted(k for v in parts.values() for k in v)
    if told != sorted(places):
        raise ValueError(f"parts.json and places.json name different sounds: {set(told) ^ set(places)}")
    index: dict[str, list[float]] = {}
    for c in (Opus(whole / "effects.ogg"), Aac(whole / "effects.m4a")):
        for part, names in parts.items():
            packets, at = runs(names, places, loops, c)
            (OUT / f"{part}.{c.ext}").write_bytes(c.file(packets))
            for k in names:
                index.setdefault(k, [0, places[k][1], places[k][2], 0])[0 if c.ext == "ogg" else 3] = round(at[k], 6)
    lines = ",\n".join(f' "{k}": {json.dumps(index[k])}' for v in parts.values() for k in v)
    (AUDIO / "places.json").write_text("{\n" + lines + "\n}\n", newline="\n")


def tunes(whole: Path) -> None:
    # Every shipped part retains the bank's leading timing packets.
    marks = {OPUS: Opus(OUT / "core.ogg"), AAC: Aac(OUT / "core.m4a")}
    index: dict[str, dict] = {}
    for name in TUNES:
        o = Opus(whole / f"{name}.ogg")
        seconds = (o.end - o.early) / SR
        index[name] = {"seconds": round(seconds, 6)}
        for c in (o, Aac(whole / f"{name}.m4a")):
            head = marks[c.step].packets[: HEAD[c.step]]
            pre, seg, data, bytes_at = round(PRE * SR / c.step), round(SEG * SR / c.step), b"", [0]
            for k in range(int(np.ceil(seconds / SEG))):
                a = k * seg - pre
                body = c.packets[max(0, a) : (k + 1) * seg + 4]
                if a >= 0:
                    data += c.file(head + body)
                elif c.step == OPUS:
                    # (a tune's first packet is right only in a decoder that has decoded nothing yet, and an Ogg says where its time 0 is)
                    data += c.file(body)
                else:
                    data += c.file(head + marks[c.step].packets[1:2] * pre + body)
                bytes_at.append(len(data))
            (OUT / f"{name}.{c.ext}").write_bytes(data)
            index[name][c.ext] = bytes_at
    (AUDIO / "tunes.json").write_text("{\n" + ",\n".join(f' "{k}": {json.dumps(v)}' for k, v in index.items()) + "\n}\n", newline="\n")


def decode(b: bytes) -> np.ndarray:
    tmp = OUT / "cut.tmp"
    tmp.write_bytes(b)
    raw = ff("-i", str(tmp), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-")
    tmp.unlink()
    return np.frombuffer(raw, np.float32).reshape(-1, 2)


def zero(x: np.ndarray) -> int:
    return int(np.argmax(np.abs(x[:, 0]) > 0.3)) - round(0.05 * SR)


def db(v: float) -> float:
    return 20 * np.log10(max(float(v), 1e-12))


def check_effects(whole: Path) -> None:
    was, now = json.loads((whole / "places.json").read_text()), json.loads((AUDIO / "places.json").read_text())
    parts = json.loads((AUDIO / "parts.json").read_text())
    for ext in ("ogg", "m4a"):
        a, worst = decode((whole / f"effects.{ext}").read_bytes()), []
        za = zero(a)
        for part, names in parts.items():
            b = decode((OUT / f"{part}.{ext}").read_bytes())
            zb = zero(b)
            print(f"{part + '.' + ext:12} {(OUT / f'{part}.{ext}').stat().st_size / 1024:6.0f} KiB {len(b) / SR:6.2f} s {b.nbytes / 2**20:5.2f} MiB decoded")
            for k in names:
                n, i, j = round(was[k][1] * SR), za + round(was[k][0] * SR), zb + round(now[k][0 if ext == "ogg" else 3] * SR)
                worst.append((db(np.abs(a[i : i + n] - b[j : j + n]).max()), db(np.sqrt(np.mean((a[i : i + n] - b[j : j + n]) ** 2))) - db(np.sqrt(np.mean(a[i : i + n] ** 2))), k))
        worst.sort(reverse=True)
        print(f"  {ext}: the largest differences (peak dBFS, dB to the sound):", [(k, round(p, 1), round(r, 1)) for p, r, k in worst[:5]])


def check_tunes(whole: Path) -> None:
    told = json.loads((AUDIO / "tunes.json").read_text())
    for ext in ("ogg", "m4a"):
        for name, t in told.items():
            a, data = decode((whole / f"{name}.{ext}").read_bytes()), (OUT / f"{name}.{ext}").read_bytes()
            step, most = OPUS if ext == "ogg" else AAC, 0.0
            for k in range(len(t[ext]) - 1):
                b = decode(data[t[ext][k] : t[ext][k + 1]])
                j, i = 0 if ext == "ogg" and not k else zero(b) + HEAD[step] * step + round(PRE * SR), round(k * SEG * SR)
                n = min(round((SEG + 0.02) * SR), len(a) - i, round(t["seconds"] * SR) - i)
                if j + n > len(b):
                    raise ValueError(f"{name}.{ext} piece {k}: {(j + n - len(b)) / SR} s short")
                most = max(most, float(np.abs(a[i : i + n] - b[j : j + n]).max()))
            print(f"{name + '.' + ext:24} {len(data) / 1024:6.0f} KiB (was {(whole / f'{name}.{ext}').stat().st_size / 1024:.0f}), {len(t[ext]) - 1} pieces, difference at most {db(most):.1f} dBFS")


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("whole", type=Path)
    p.add_argument("--check", action="store_true")
    p.add_argument("--only", choices=("effects", "music", "effects,music", "music,effects"), default="effects,music")
    o = p.parse_args()
    only = o.only.split(",")
    if "effects" in only:
        if not o.check:
            effects(o.whole)
        check_effects(o.whole)
    if "music" in only:
        if not o.check:
            tunes(o.whole)
        check_tunes(o.whole)


if __name__ == "__main__":
    main()
