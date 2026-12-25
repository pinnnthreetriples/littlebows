"""The field behind the symbols of «Барабаны» made calmer, so that the symbols lead: the cloth deeper and less blue in its middle, its diamond cord fainter;
the rubies of the crests and of the joints out, a gem of dark garnet and of gold in their place: red is left to the prizes.
    python3 tools/calm-field.py      out of the pictures as they were at FROM, into art/; then node tools/build-assets.mjs"""
import io
import pathlib
import subprocess

import numpy as np
from PIL import Image, ImageFilter

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
FROM = "3241c0792"


def was(name):
    return Image.open(io.BytesIO(subprocess.check_output(["git", "show", f"{FROM}:./{name}.png"], cwd=ART))).convert("RGBA")


def lum(a):
    return (a[..., :3] @ np.array([0.299, 0.587, 0.114]))[..., None]


def cloth():
    im = was("home/rl_dr_i")
    a = np.asarray(im).astype(float)
    # the slow light of it goes down, its fine weave stays, what lies between them (the cord) is fainter
    slow = np.asarray(im.filter(ImageFilter.GaussianBlur(26))).astype(float)
    fine = np.asarray(im.filter(ImageFilter.GaussianBlur(1.2))).astype(float)
    rgb = slow[..., :3] * np.array([0.7, 0.68, 0.7]) + (fine - slow)[..., :3] * 0.45 + (a - fine)[..., :3] * 0.8
    a[..., :3] = np.clip(rgb, 0, 255)
    return a


def quiet(name, to):
    a = np.asarray(was(name)).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    red = np.clip((r - np.maximum(g, b) * 1.45 - 6) / 36, 0, 1)[..., None]
    v = lum(a) / 255
    a[..., :3] = a[..., :3] * (1 - red) + np.clip(np.array(to, float) * (0.35 + 2.6 * v) + 255 * np.clip(v - 0.55, 0, 1), 0, 255) * red
    return a


for name, a in (("home/rl_dr_i", cloth()), ("home/rl_crest", quiet("home/rl_crest", (92, 22, 44))), ("rl_col_joint", quiet("rl_col_joint", (176, 104, 20)))):
    Image.fromarray(np.uint8(np.round(a)), "RGBA").save(ART / f"{name}.png", optimize=True)
    print(name, a.shape)
