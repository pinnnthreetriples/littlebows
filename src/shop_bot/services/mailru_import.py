"""«☁️ Импорт из Облака»: a link for every video file of a Mail.ru Cloud folder, added to the
archive «🎬 Купить видео» sells. A link opens one file only; files imported before are skipped,
so running it again adds just the new ones."""

from dataclasses import dataclass
from pathlib import PurePosixPath

from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services.mailru_cloud import LOGIN_KEY, PASSWORD_KEY, CloudError, MailruCloud

VIDEO_SUFFIXES = frozenset(
    {".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v", ".wmv", ".flv", ".mpg", ".mpeg", ".3gp"}
)
SAVE_EVERY = 50  # links committed in batches: a stop halfway keeps what is done
GIVE_UP_AFTER = 5  # failures in a row: the Cloud is down or refuses, no point in going on


@dataclass
class ImportReport:
    added: int = 0
    known: int = 0
    skipped: int = 0
    failed: int = 0
    stopped: str = ""

    def text(self) -> str:
        lines = [
            "☁️ Импорт из Облака " + ("остановлен." if self.stopped else "закончен."),
            f"➕ Новых видео: {self.added}",
            f"♻️ Уже были: {self.known}",
        ]
        if self.skipped:
            lines.append(f"🙈 Не видео (пропущено): {self.skipped}")
        if self.failed:
            lines.append(f"⚠️ Без ссылки: {self.failed}")
        if self.stopped:
            lines.append(f"{self.stopped} Запустите импорт ещё раз: готовое не пропадёт.")
        return "\n".join(lines)


async def account(uow: Uow) -> tuple[str, str] | None:
    """The login and app password the admin saved in the settings; None until both are there."""
    login = (await uow.settings.get(LOGIN_KEY)).strip()
    password = (await uow.settings.get(PASSWORD_KEY)).strip()
    return (login, password) if login and password else None


def folder_path(raw: str) -> str:
    """«Видео/Новые/» -> «/Видео/Новые»; the root is «/»."""
    return "/" + raw.strip().strip("/")


def is_video(path: str) -> bool:
    return PurePosixPath(path).suffix.lower() in VIDEO_SUFFIXES


async def import_folder(maker: async_sessionmaker, cloud: MailruCloud, folder: str) -> ImportReport:
    """Raises CloudError when the folder cannot be read at all; a file without a link is counted."""
    files = await cloud.files(folder)
    videos = [file.path for file in files if is_video(file.path)]
    async with maker() as session:
        known = await Uow(session).videos.cloud_paths()
    todo = [path for path in videos if path not in known]
    report = ImportReport(skipped=len(files) - len(videos), known=len(videos) - len(todo))
    async with maker() as session:
        uow = Uow(session)
        await _publish_all(uow, cloud, todo, report)
        await uow.commit()
    return report


async def _publish_all(
    uow: Uow, cloud: MailruCloud, paths: list[str], report: ImportReport
) -> None:
    in_a_row = 0
    for number, path in enumerate(paths, 1):
        try:
            url = await cloud.publish(path)
        except CloudError as error:
            report.failed += 1
            in_a_row += 1
            if in_a_row >= GIVE_UP_AFTER:
                report.stopped = str(error)
                return
            continue
        in_a_row = 0
        report.added += await uow.videos.add_cloud(path, url)
        if number % SAVE_EVERY == 0:
            await uow.commit()
