"""What a statistic covers: the stretch of time from `since` (in) to `until` (out), naive UTC as
the database keeps it, None on a side is no bound there; and whose rows are left out (`without`:
the admins, who only check the shop). Every counter and every list of the statistics filters
through `Span.bounds`, so a counter and its list cannot disagree."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import ColumnElement, SQLColumnExpression


def others(
    who: SQLColumnExpression[int] | SQLColumnExpression[int | None], without: frozenset[int]
) -> list[ColumnElement[bool]]:
    """The condition that leaves out the rows of the people in `without`; `who`: whose a row is."""
    return [who.not_in(sorted(without))] if without else []


@dataclass(frozen=True)
class Span:
    since: datetime | None = None
    until: datetime | None = None
    without: frozenset[int] = frozenset()

    def bounds(
        self,
        moment: SQLColumnExpression[datetime],
        who: SQLColumnExpression[int] | SQLColumnExpression[int | None],
    ) -> list[ColumnElement[bool]]:
        """The conditions that keep `moment` inside the span (`>= since`, `< until`) and leave
        out the rows of `without`."""
        found = others(who, self.without)
        if self.since is not None:
            found.append(moment >= self.since)
        if self.until is not None:
            found.append(moment < self.until)
        return found


ALL_TIME = Span()
