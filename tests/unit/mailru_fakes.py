"""A fake Mail.ru Cloud for respx: a folder tree, a token endpoint and the public links."""

import httpx
import respx

OAUTH = "https://o2.mail.ru/token"
FOLDER = "https://cloud.mail.ru/api/m1/folder"
PUBLISH = "https://cloud.mail.ru/api/m1/file/publish"
LOGIN = "shop@mail.ru"
PASSWORD = "app-password"  # noqa: S105 - fake test value


def sub(home: str, name: str) -> dict:
    return {"kind": "folder", "home": f"{home.rstrip('/')}/{name}"}


def file(home: str, name: str) -> dict:
    return {"kind": "file", "home": f"{home.rstrip('/')}/{name}", "size": 10}


class FakeCloud:
    """`tree` maps a folder path to its items; every route is registered on the current respx."""

    def __init__(self, tree: dict[str, list[dict]]) -> None:
        self.tree = tree
        self.published: list[str] = []
        self.sign_ins = 0
        self.expire_once = False
        self.broken: set[str] = set()
        self.token = respx.post(OAUTH).mock(side_effect=self._token)
        self.list = respx.post(FOLDER).mock(side_effect=self._folder)
        self.publish = respx.post(PUBLISH).mock(side_effect=self._publish)

    def _token(self, request: httpx.Request) -> httpx.Response:
        form = httpx.QueryParams(request.content.decode())
        if form.get("username") != LOGIN or form.get("password") != PASSWORD:
            return httpx.Response(401, json={"error": "invalid_grant"})
        self.sign_ins += 1
        return httpx.Response(200, json={"access_token": f"token-{self.sign_ins}"})

    def _folder(self, request: httpx.Request) -> httpx.Response:
        if self.expire_once:  # the token ran out: the answer is 200 with a 403 inside
            self.expire_once = False
            return httpx.Response(200, json={"body": "token", "status": 403})
        home = httpx.QueryParams(request.content.decode()).get("home", "")
        if home not in self.tree:
            return httpx.Response(404, json={"body": {"home": {"error": "not_exists"}}})
        items = self.tree[home]
        offset = int(request.url.params["offset"])
        limit = int(request.url.params["limit"])
        count = {"folders": sum(i["kind"] == "folder" for i in items), "files": 0}
        count["files"] = len(items) - count["folders"]
        body = {"list": items[offset : offset + limit], "count": count}
        return httpx.Response(200, json={"body": body, "status": 200})

    def _publish(self, request: httpx.Request) -> httpx.Response:
        home = httpx.QueryParams(request.content.decode()).get("home", "")
        if home in self.broken:
            return httpx.Response(500, json={"body": "internal", "status": 500})
        self.published.append(home)
        return httpx.Response(
            200, json={"body": f"code{len(self.published)}/{len(home)}", "status": 200}
        )
