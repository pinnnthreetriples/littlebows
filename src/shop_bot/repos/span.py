"""The stretch of time a statistic covers: from `since` (in) to `until` (out), naive UTC as the
database keeps it; None on a side is no bound there. Every counter and every list of the
statistics filters through `Span.bounds`, so a counter and its list cannot disagree."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import ColumnElement, SQLColumnExpression


@dataclass(frozen=True)
class Span:
    since: datetime | None = None
    until: datetime | None = None

    def bounds(self, moment: SQLColumnExpression[datetime]) -> list[ColumnElement[bool]]:
        """The conditions that keep `moment` inside the span: `>= since`, `< until`."""
        found: list[ColumnElement[bool]] = []
        if self.since is not None:
            found.append(moment >= self.since)
        if self.until is not None:
            found.append(moment < self.until)
        return found


ALL_TIME = Span()
