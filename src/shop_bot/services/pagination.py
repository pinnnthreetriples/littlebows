from dataclasses import dataclass


@dataclass(frozen=True)
class Page[T]:
    items: list[T]
    number: int
    total: int


def page_count(size: int, per_page: int) -> int:
    return max(1, -(-size // per_page))


def paginate[T](items: list[T], number: int, per_page: int) -> Page[T]:
    total = page_count(len(items), per_page)
    number = min(max(number, 1), total)
    start = (number - 1) * per_page
    return Page(items=items[start : start + per_page], number=number, total=total)


def wrap_index(index: int, size: int) -> int:
    return index % size if size else 0
