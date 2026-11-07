"""Mail.ru Cloud through its unofficial web API (the one rclone uses): sign in with an app
password, list a folder, make the public link of one file. Mail.ru documents none of it, so
anything here may stop working when the Cloud changes."""

from dataclasses import dataclass
from types import TracebackType
from typing import Any, Self

import httpx

API = "https://cloud.mail.ru"
PUBLIC = f"{API}/public/"
OAUTH_URL = "https://o2.mail.ru/token"
CLIENT_ID = "cloud-win"
PAGE = 500
TIMEOUT = 30.0
EXPIRED = (401, 403)
# Where the admin's account is kept (table `settings`); the password stays out of the backup.
LOGIN_KEY = "mailru_login"
PASSWORD_KEY = "mailru_app_password"  # noqa: S105 - the name of a setting, not a password


class CloudError(Exception):
    """The Cloud refused or did not answer; the text is for the admin."""


@dataclass(frozen=True)
class CloudFile:
    path: str
    size: int


class MailruCloud:
    def __init__(self, login: str, app_password: str) -> None:
        self._login = login
        self._password = app_password
        self._token = ""
        self._http = httpx.AsyncClient(timeout=TIMEOUT)

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(
        self,
        kind: type[BaseException] | None,
        error: BaseException | None,
        trace: TracebackType | None,
    ) -> None:
        await self._http.aclose()

    async def _sign_in(self) -> None:
        form = {
            "client_id": CLIENT_ID,
            "grant_type": "password",
            "username": self._login,
            "password": self._password,
        }
        try:
            response = await self._http.post(OAUTH_URL, data=form)
            token = response.json().get("access_token") if response.is_success else None
        except (httpx.HTTPError, ValueError) as error:
            raise CloudError("Облако не отвечает, попробуйте позже.") from error
        if not token:
            raise CloudError(
                "Облако не пустило бота: проверьте MAILRU_LOGIN и пароль для внешних приложений."
            )
        self._token = str(token)

    async def _once(self, path: str, params: dict[str, Any], form: dict[str, str]) -> Any:
        try:
            response = await self._http.post(
                API + path, params={**params, "access_token": self._token}, data=form
            )
            data = response.json()
        except (httpx.HTTPError, ValueError) as error:
            raise CloudError("Облако не отвечает, попробуйте позже.") from error
        status = data.get("status") if isinstance(data, dict) else None
        return response.status_code, status, data

    async def _call(self, path: str, form: dict[str, str], params: dict[str, Any] | None = None):
        """The `body` of the answer; one new sign-in when the token has run out."""
        if not self._token:
            await self._sign_in()
        code, status, data = await self._once(path, params or {}, form)
        if code in EXPIRED or status in EXPIRED:
            await self._sign_in()
            code, status, data = await self._once(path, params or {}, form)
        if code == 404 or status == 404:
            raise CloudError("В Облаке нет такой папки или файла.")
        if not 200 <= code < 300 or status not in (None, 200):
            raise CloudError(f"Облако ответило ошибкой {status or code}.")
        return data.get("body")

    async def files(self, folder: str) -> list[CloudFile]:
        """Every file under `folder`, the subfolders' too."""
        found: list[CloudFile] = []
        todo = [folder]
        while todo:
            top = todo.pop()
            offset = 0
            while True:
                params = {"offset": offset, "limit": PAGE}
                body = await self._call("/api/m1/folder", {"home": top}, params)
                if not isinstance(body, dict):
                    raise CloudError("Облако прислало непонятный ответ.")
                items = body.get("list") or []
                for item in items:
                    if item.get("kind") == "folder":
                        todo.append(str(item["home"]))
                    else:
                        found.append(CloudFile(str(item["home"]), int(item.get("size") or 0)))
                offset += len(items)
                count = body.get("count") or {}
                if not items or offset >= count.get("files", 0) + count.get("folders", 0):
                    break
        return found

    async def publish(self, path: str) -> str:
        """The public link that opens this one file and nothing else around it."""
        code = await self._call("/api/m1/file/publish", {"home": path})
        if not isinstance(code, str) or not code.strip("/"):
            raise CloudError("Облако не дало ссылку на файл.")
        return PUBLIC + code.lstrip("/")
