import pytest
import respx
from sqlalchemy.ext.asyncio import async_sessionmaker

from shop_bot.repos.uow import Uow
from shop_bot.services import mailru_cloud
from shop_bot.services.mailru_cloud import CloudError, MailruCloud
from shop_bot.services.mailru_import import GIVE_UP_AFTER, folder_path, import_folder
from tests.unit.mailru_fakes import LOGIN, PASSWORD, FakeCloud, file, sub


def _tree() -> dict[str, list[dict]]:
    return {
        "/Видео": [
            file("/Видео", "a.mp4"),
            file("/Видео", "b.MOV"),
            file("/Видео", "cover.jpg"),
            sub("/Видео", "Новые"),
        ],
        "/Видео/Новые": [file("/Видео/Новые", "c.mkv")],
    }


def _cloud() -> MailruCloud:
    return MailruCloud(LOGIN, PASSWORD)


@respx.mock
async def test_the_files_of_a_folder_and_its_subfolders_come_page_by_page(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(mailru_cloud, "PAGE", 2)
    fake = FakeCloud(_tree())
    async with _cloud() as cloud:
        files = await cloud.files("/Видео")
    assert sorted(f.path for f in files) == sorted(
        ["/Видео/a.mp4", "/Видео/b.MOV", "/Видео/cover.jpg", "/Видео/Новые/c.mkv"]
    )
    assert fake.list.call_count == 3  # two pages of the top folder and one of the subfolder


@respx.mock
async def test_a_public_link_is_made_for_one_file() -> None:
    FakeCloud(_tree())
    async with _cloud() as cloud:
        link = await cloud.publish("/Видео/a.mp4")
    assert link.startswith("https://cloud.mail.ru/public/code1/")


@respx.mock
async def test_a_wrong_password_is_told_to_the_admin() -> None:
    FakeCloud(_tree())
    async with MailruCloud(LOGIN, "wrong") as cloud:
        with pytest.raises(CloudError, match="MAILRU_LOGIN"):
            await cloud.files("/Видео")


@respx.mock
async def test_an_expired_token_is_renewed_once() -> None:
    fake = FakeCloud(_tree())
    fake.expire_once = True
    async with _cloud() as cloud:
        files = await cloud.files("/Видео/Новые")
    assert [f.path for f in files] == ["/Видео/Новые/c.mkv"] and fake.sign_ins == 2


@respx.mock
async def test_a_missing_folder_is_reported() -> None:
    FakeCloud(_tree())
    async with _cloud() as cloud:
        with pytest.raises(CloudError, match="нет такой папки"):
            await cloud.files("/Нет")


async def test_a_folder_path_is_written_the_cloud_way() -> None:
    assert folder_path(" Видео/Новые/ ") == "/Видео/Новые"
    assert folder_path("/") == "/"


@respx.mock
async def test_only_videos_get_links_and_a_second_run_adds_the_new_ones(
    sessionmaker: async_sessionmaker,
) -> None:
    fake = FakeCloud(_tree())
    async with _cloud() as cloud:
        first = await import_folder(sessionmaker, cloud, "/Видео")
    assert (first.added, first.known, first.skipped, first.failed) == (3, 0, 1, 0)
    assert sorted(fake.published) == sorted(["/Видео/a.mp4", "/Видео/b.MOV", "/Видео/Новые/c.mkv"])
    fake.tree["/Видео"].append(file("/Видео", "d.mp4"))
    async with _cloud() as cloud:
        second = await import_folder(sessionmaker, cloud, "/Видео")
    assert (second.added, second.known) == (1, 3) and fake.published[-1] == "/Видео/d.mp4"
    async with sessionmaker() as session:
        assert await Uow(session).videos.count() == 4


@respx.mock
async def test_a_link_added_by_hand_is_not_added_twice(sessionmaker: async_sessionmaker) -> None:
    fake = FakeCloud({"/V": [file("/V", "a.mp4")]})
    async with sessionmaker() as session:
        uow = Uow(session)
        await uow.videos.add_links(["https://cloud.mail.ru/public/code1/8"])
        await uow.commit()
    async with _cloud() as cloud:
        report = await import_folder(sessionmaker, cloud, "/V")
    assert report.added == 0 and fake.published == ["/V/a.mp4"]
    async with sessionmaker() as session:
        uow = Uow(session)
        assert await uow.videos.count() == 1 and await uow.videos.cloud_paths() == {"/V/a.mp4"}


@respx.mock
async def test_a_file_without_a_link_is_counted_and_the_rest_go_on(
    sessionmaker: async_sessionmaker,
) -> None:
    fake = FakeCloud({"/V": [file("/V", "a.mp4"), file("/V", "b.mp4"), file("/V", "c.mp4")]})
    fake.broken.add("/V/b.mp4")
    async with _cloud() as cloud:
        report = await import_folder(sessionmaker, cloud, "/V")
    assert (report.added, report.failed, report.stopped) == (2, 1, "")
    assert "⚠️ Без ссылки: 1" in report.text()


@respx.mock
async def test_the_import_stops_when_the_cloud_keeps_failing(
    sessionmaker: async_sessionmaker,
) -> None:
    names = [f"{n}.mp4" for n in range(GIVE_UP_AFTER + 3)]
    fake = FakeCloud({"/V": [file("/V", name) for name in names]})
    fake.broken.update(f"/V/{name}" for name in names[1:])
    async with _cloud() as cloud:
        report = await import_folder(sessionmaker, cloud, "/V")
    assert report.added == 1 and report.failed == GIVE_UP_AFTER and report.stopped
    assert "остановлен" in report.text() and "Запустите импорт ещё раз" in report.text()
    async with sessionmaker() as session:
        assert await Uow(session).videos.count() == 1  # what was done is kept
