"""Tiny Lottie animations for the tests: a circle that grows and shrinks."""

import gzip
import json
from typing import Any


def pulse(width: int = 512, height: int = 512, frames: int = 60, rate: int = 30) -> dict[str, Any]:
    def key(at: int, size: int) -> dict[str, Any]:
        return {
            "t": at,
            "s": [size, size, 100],
            "i": {"x": [0.5], "y": [0.5]},
            "o": {"x": [0.5], "y": [0.5]},
        }

    circle = {"ty": "el", "d": 1, "s": {"a": 0, "k": [300, 300]}, "p": {"a": 0, "k": [0, 0]}}
    paint = {"ty": "fl", "c": {"a": 0, "k": [1, 0.4, 0.6, 1]}, "o": {"a": 0, "k": 100}}
    place = {
        "ty": "tr",
        "p": {"a": 0, "k": [0, 0]},
        "a": {"a": 0, "k": [0, 0]},
        "s": {"a": 0, "k": [100, 100]},
        "r": {"a": 0, "k": 0},
        "o": {"a": 0, "k": 100},
    }
    layer = {
        "ddd": 0,
        "ind": 1,
        "ty": 4,
        "nm": "pulse",
        "sr": 1,
        "ao": 0,
        "ip": 0,
        "op": frames,
        "st": 0,
        "bm": 0,
        "ks": {
            "o": {"a": 0, "k": 100},
            "r": {"a": 0, "k": 0},
            "a": {"a": 0, "k": [0, 0, 0]},
            "p": {"a": 0, "k": [width / 2, height / 2, 0]},
            "s": {
                "a": 1,
                "k": [key(0, 60), key(frames // 2, 100), {"t": frames, "s": [60, 60, 100]}],
            },
        },
        "shapes": [{"ty": "gr", "it": [circle, paint, place]}],
    }
    return {
        "v": "5.5.2",
        "fr": rate,
        "ip": 0,
        "op": frames,
        "w": width,
        "h": height,
        "ddd": 0,
        "assets": [],
        "layers": [layer],
    }


def tgs(animation: dict[str, Any]) -> bytes:
    return gzip.compress(json.dumps(animation).encode())
