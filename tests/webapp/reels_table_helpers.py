"""The bodies the owner's page «БАРАБАНЫ» sends (webapp/admin_reels.py), from what it was shown."""

from typing import Any

PATH = "/api/admin/reels"
CHECK = f"{PATH}/check"
GEARS, PCT = "reels_gears_enabled", "reels_fund_pct"


def draft_of(shown: dict[str, Any], **settings: Any) -> dict[str, Any]:
    """The page's body of a check for the table as it is shown."""
    return {"prizes": chances_of(shown), "settings": settings}


def chances_of(shown: dict[str, Any]) -> list[dict[str, int]]:
    return [
        {key: prize[key] for key in ("id", "free", "bought")}
        for prize in shown["prizes"]
        if prize["kind"] != "empty"
    ]


def put_of(shown: dict[str, Any], body: dict[str, Any]) -> dict[str, Any]:
    """The body of a save: the draft and what its page was drawn from."""
    prizes = [
        {key: prize[key] for key in ("id", "kind", "amount", "free", "bought")}
        for prize in shown["prizes"]
        if prize["kind"] != "empty"
    ]
    old = {key: shown["settings"][key] for key in body["settings"]}
    return body | {"was": {"prizes": prizes, "settings": old}}


def row_of(body: dict[str, Any], shown: dict[str, Any], kind: str, amount: int) -> dict[str, int]:
    """The line of a draft for this prize."""
    key = next(p["id"] for p in shown["prizes"] if (p["kind"], p["amount"]) == (kind, amount))
    return next(row for row in body["prizes"] if row["id"] == key)
