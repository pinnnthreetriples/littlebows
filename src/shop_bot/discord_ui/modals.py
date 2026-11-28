"""A `ModalSpec` as the discord.py modal that carries it, and the values of a submit.

Like view.py: discord.py keeps every modal it sends in memory and calls its `on_submit`. Here
the submit is routed by `ShopClient.on_interaction` (type `modal_submit`, custom_id
`m:<name>:<arg>`) to the `@dmodal` handler, so the form works after a restart. The sent modal
is stopped, and discord.py never stores a finished one."""

from collections.abc import Mapping
from typing import Any

import discord

from shop_bot.discord_ui.reply import ModalInput, ModalSpec
from shop_bot.discord_ui.views.registry import dmodal

__all__ = ["dmodal", "parse_modal_id", "submitted_values", "to_modal"]

MAX_TITLE = 45
MAX_LABEL = 45
MAX_PLACEHOLDER = 100
MAX_TEXT = 4000


def _field(spec: ModalInput) -> discord.ui.TextInput:
    longest = min(spec.max_length or MAX_TEXT, MAX_TEXT)
    return discord.ui.TextInput(
        label=spec.label[:MAX_LABEL],
        custom_id=spec.key,
        style=discord.TextStyle.paragraph if spec.paragraph else discord.TextStyle.short,
        placeholder=spec.placeholder[:MAX_PLACEHOLDER] if spec.placeholder else None,
        default=spec.default[:longest] if spec.default else None,
        required=spec.required,
        min_length=min(spec.min_length, longest) or None,
        max_length=longest,
    )


def to_modal(spec: ModalSpec) -> discord.ui.Modal:
    """Call from a running event loop: Modal needs one."""
    modal = discord.ui.Modal(title=spec.title[:MAX_TITLE], custom_id=spec.custom_id, timeout=None)
    for field in spec.inputs:
        modal.add_item(_field(field))
    modal.stop()  # a carrier only: see the module docstring
    return modal


def parse_modal_id(custom_id: str) -> tuple[str, int] | None:
    """("name", arg) for `m:<name>:<arg>`; None for anything else."""
    prefix, _, rest = custom_id.partition(":")
    name, _, arg = rest.rpartition(":")
    if prefix != "m" or not name or not arg.lstrip("-").isdigit():
        return None
    return name, int(arg)


def _walk(node: object, found: dict[str, str]) -> None:
    if isinstance(node, Mapping):
        if "custom_id" in node and isinstance(node.get("value"), str):
            found[str(node["custom_id"])] = node["value"]
        for child in node.values():
            _walk(child, found)
    elif isinstance(node, list):
        for child in node:
            _walk(child, found)


def submitted_values(data: Mapping[str, Any]) -> dict[str, str]:
    """The typed text by input key, from the payload of a modal submit (rows or labels alike)."""
    found: dict[str, str] = {}
    _walk(data.get("components", []), found)
    return found
