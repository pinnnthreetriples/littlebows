"""The texts of the Mini App page for the player: written in Russian here, translated by
services/i18n.py like every message, and sent to the page in the player's language with
GET /api/state. The page asks for a text with its Russian words, so a page without a server
(mock mode) still reads in Russian."""

from shop_bot.services.i18n import mark, t

UI_TEXTS = (
    mark("Испытай удачу"),
    mark("Призы — видео из архива"),
    mark("Бесплатно"),
    mark("Есть бесплатная попытка"),
    mark("Следующая бесплатная — через {time}"),
    mark("{h} ч {m} мин"),
    mark("{m} мин"),
    mark("Куплено попыток: {n}"),
    mark("Купить"),
    mark("В каждой игре — одна бесплатная попытка в день, она обновляется в 00:00 по Москве."),
    mark("Напоминать о бесплатной попытке"),
    mark("Напоминания включены"),
    mark("Напоминания выключены"),
    mark("Оплачено! Попытки начислены"),
    mark("Оплатите счёт в CryptoBot — попытки появятся здесь"),
    mark("Бесплатная попытка"),
    mark("Играть · попыток: {n}"),
    mark("Купить попытки"),
    mark("Следующая бесплатная попытка — через {time}"),
    mark("Назад"),
    mark("Нет связи. Результат сохранится — откройте игру снова"),
    mark("Что-то пошло не так. Попробуйте ещё раз"),
    mark("Загрузка"),
    mark("Нет связи"),
    mark("Не удалось загрузить игры. Проверьте интернет и попробуйте снова."),
    mark("Повторить"),
    mark("Крутим…"),
    mark("Кости летят…"),
    mark("Сумма {n}"),
    mark("Игральные кости"),
    mark("Клетка {n}"),
    mark("Осталось открыть: {n}"),
    mark("Раскрываем поле…"),
    mark("Выбирайте клетки на поле"),
    mark("Выигрыш"),
    mark("Понятно"),
    mark("Отлично"),
    mark("Не повезло"),
    mark("Цена в магазине {price}"),
    mark("В этот раз без видео — повезёт в следующий"),
    mark("Видео уже в чате с ботом"),
    mark("🎟 Попытки: +{n}"),
    mark("Попыток на балансе: {n}"),
    mark("Подходят для любой игры."),
    mark("Выберите способ оплаты"),
    mark("Звёзды"),
    mark("Закрыть"),
    mark("Обычный"),
    mark("Редкий"),
    mark("Эпический"),
    mark("Легендарный"),
    mark("Колесо остановится на вашем призе"),
    mark("Сумма очков определяет редкость приза"),
    mark("Нажмите «Играть», затем откройте 3 клетки"),
    mark("{who} выиграл(а) {prize}"),
    mark("Мини-игры с призами"),
)


def ui_texts() -> dict[str, str]:
    """Every text of the page in the current language."""
    return {text: t(text) for text in UI_TEXTS}
