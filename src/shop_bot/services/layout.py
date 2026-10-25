from itertools import groupby

Grid = list[list[int]]


def to_grid(items: list[tuple[int, int, int]]) -> Grid:
    ordered = sorted(items, key=lambda item: (item[1], item[2]))
    return [[item[0] for item in group] for _, group in groupby(ordered, key=lambda i: i[1])]


def positions(grid: Grid) -> dict[int, tuple[int, int]]:
    return {bid: (r, p) for r, row in enumerate(grid) for p, bid in enumerate(row)}


def _locate(grid: Grid, button_id: int) -> tuple[int, int]:
    for r, row in enumerate(grid):
        if button_id in row:
            return r, row.index(button_id)
    raise KeyError(button_id)


def move_row(grid: Grid, button_id: int, delta: int) -> Grid:
    r, _ = _locate(grid, button_id)
    target = r + delta
    if not 0 <= target < len(grid):
        return grid
    grid = [row[:] for row in grid]
    grid[r], grid[target] = grid[target], grid[r]
    return grid


def move_in_row(grid: Grid, button_id: int, delta: int) -> Grid:
    r, p = _locate(grid, button_id)
    target = p + delta
    if not 0 <= target < len(grid[r]):
        return grid
    grid = [row[:] for row in grid]
    grid[r][p], grid[r][target] = grid[r][target], grid[r][p]
    return grid


def join_prev(grid: Grid, button_id: int) -> Grid:
    r, p = _locate(grid, button_id)
    if r == 0:
        return grid
    grid = [row[:] for row in grid]
    grid[r].pop(p)
    grid[r - 1].append(button_id)
    return [row for row in grid if row]


def split_out(grid: Grid, button_id: int) -> Grid:
    r, p = _locate(grid, button_id)
    if len(grid[r]) == 1:
        return grid
    grid = [row[:] for row in grid]
    grid[r].pop(p)
    grid.insert(r + 1, [button_id])
    return grid
