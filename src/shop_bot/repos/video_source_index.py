"""Transaction-local post lookups and ownership proofs for channel configuration."""

from __future__ import annotations

from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from shop_bot.db.models.videos import VideoAlias, VideoLink
from shop_bot.repos.video_aliases import normalize
from shop_bot.services.channel_posts import parse_post


def _union[K](left: dict[K, set[str]], right: dict[K, set[str]]) -> dict[K, set[str]]:
    if len(left) < len(right):
        left, right = right, left
    for key, values in right.items():
        current = left.get(key)
        if current is None:
            left[key] = values
        elif len(current) < len(values):
            values.update(current)
            left[key] = values
        else:
            current.update(values)
    return left


@dataclass
class PostOwnership:
    verified: dict[str, set[str]] = field(default_factory=dict)
    numbered: dict[int, set[str]] = field(default_factory=dict)
    anchored: bool = False

    def add(self, url: str, channel: str | None) -> None:
        post = parse_post(url)
        numeric = post is not None and isinstance(post[0], int)
        self.anchored = self.anchored or bool(channel or numeric)
        if channel:
            self.verified.setdefault(normalize(url), set()).add(channel)
        if post is not None and isinstance(post[0], int):
            self.numbered.setdefault(post[1], set()).add(str(post[0]))

    def merge(self, other: PostOwnership) -> None:
        self.verified = _union(self.verified, other.verified)
        self.numbered = _union(self.numbered, other.numbered)
        self.anchored = self.anchored or other.anchored

    def owners(self, url: str) -> set[str] | None:
        post = parse_post(url)
        known = self.verified.get(normalize(url)) or (
            self.numbered.get(post[1]) if post is not None else None
        )
        if known:
            return known
        return set() if self.anchored else None


class SourceIndex:
    def __init__(self, links: list[VideoLink], aliases: list[VideoAlias]) -> None:
        self.links = {row.id: row for row in links}
        self.canonical: dict[str, set[int]] = {}
        self.aliases = {row.url: (row.link_id, row.channel_id) for row in aliases}
        self.groups: dict[str, dict[int, set[str]]] = {}
        self.parents: dict[int, int] = {}
        self.proofs = {row.id: PostOwnership() for row in links}
        for row in links:
            self.canonical.setdefault(normalize(row.url), set()).add(row.id)
        for link_id, url, channel in [
            *((row.id, row.url, None) for row in links),
            *((row.link_id, row.url, row.channel_id) for row in aliases),
        ]:
            self.proofs[link_id].add(url, channel)
            post = parse_post(url)
            if post and isinstance(post[0], str):
                self.groups.setdefault(post[0].lower(), {}).setdefault(post[1], set()).add(url)

    @classmethod
    async def load(cls, session: AsyncSession) -> SourceIndex:
        links = select(VideoLink).order_by(VideoLink.id).execution_options(populate_existing=True)
        aliases = select(VideoAlias).execution_options(populate_existing=True)
        return cls(list(await session.scalars(links)), list(await session.scalars(aliases)))

    def root(self, link_id: int) -> int:
        path = []
        while link_id in self.parents:
            path.append(link_id)
            link_id = self.parents[link_id]
        for child in path:
            self.parents[child] = link_id
        return link_id

    def matching(self, urls: list[str]) -> list[VideoLink]:
        ids: set[int] = set()
        for url in urls:
            key = normalize(url)
            ids.update(self.root(link_id) for link_id in self.canonical.get(key, ()))
            if alias := self.aliases.get(key):
                ids.add(self.root(alias[0]))
        return [self.links[link_id] for link_id in sorted(ids)]

    def targets(self, urls: list[str]) -> dict[str, VideoLink]:
        result = {}
        for url in urls:
            key = normalize(url)
            if alias := self.aliases.get(key):
                result[key] = self.links[self.root(alias[0])]
            elif canonical := self.canonical.get(key):
                result[key] = self.links[min(self.root(link_id) for link_id in canonical)]
        return result

    def owners(self, url: str, links: list[VideoLink]) -> set[str] | None:
        key, post = normalize(url), parse_post(url)
        verified, numbered, anchored = set(), set(), False
        for link in links:
            proof = self.proofs[self.root(link.id)]
            verified.update(proof.verified.get(key, ()))
            if post is not None:
                numbered.update(proof.numbered.get(post[1], ()))
            anchored = anchored or proof.anchored
        if verified or numbered:
            return verified or numbered
        return set() if anchored else None

    def remember(self, url: str, link_id: int, channel: str | None = None) -> None:
        key, link_id = normalize(url), self.root(link_id)
        old = self.aliases.get(key)
        if channel and old and old[1] not in (None, channel):
            return
        source = (old[1] if old else None) or channel
        self.aliases[key] = (link_id, source)
        self.proofs[link_id].add(key, source)

    def merge(self, survivor: VideoLink, duplicate: VideoLink, old_url: str) -> None:
        self.canonical[normalize(old_url)].discard(duplicate.id)
        self.parents[duplicate.id] = survivor.id
        self.proofs[survivor.id].merge(self.proofs.pop(duplicate.id))
        self.remember(old_url, survivor.id)
