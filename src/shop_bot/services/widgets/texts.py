"""Every word of the card, in the language of the buyer (the catalogs of services/i18n.py).

The widget cannot ask the bot for words, so they travel inside its HTML (render.py): a short key
for each. `{n}`-style holes are filled by the widget's script, with numbers the bot computed."""

from shop_bot.services.i18n import t


def _screens() -> dict[str, str]:
    return {
        "h": t("Выберите количество видео"),
        "v0": t("Счёт готов"),
        "buy": t("Купить"),
        "fr": t("Получить бесплатно"),
        "pay": t("Оплатить"),
        "ch": t("Изменить количество"),
        "rf": t("Обновить"),
        "m1": t("Готовим счёт…"),
        "t0": t("Итого: {n} видео"),
        "t1": t("Бесплатно"),
        "i0": t("В архиве доступно {st} видео"),
        "i1": t("Промокод"),
        "i2": t("Счёт №{iid} · действует {lf} мин"),
        "n0": t("Видео пока нет в наличии"),
        "n1": t("Загляните позже."),
    }


def _notes() -> dict[str, str]:
    return {
        "c0": t("Условия изменились"),
        "c1": t("Итого изменилось: теперь {t}. Нажмите ещё раз."),
        "l0": t("Столько нет"),
        "l1": t("В архиве осталось {st} видео. Выберите меньше."),
        "p0": t("Оплата звёздами недоступна"),
        "p1": t("Попробуйте позже или напишите в поддержку."),
        "r0": t("Слишком часто"),
        "r1": t("Подождите секунду и повторите."),
        "e0": t("Ничего не списано"),
        "e1": t("Нет связи с ботом. Попробуйте ещё раз."),
        "o0": t("Карточка устарела"),
        "o1": t("Откройте покупку заново."),
        "o2": t("Открыть покупку"),
    }


def texts() -> dict[str, str]:
    """The words of the card in the current language."""
    return {**_screens(), **_notes()}
