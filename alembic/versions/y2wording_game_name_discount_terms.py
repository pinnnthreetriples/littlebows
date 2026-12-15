"""One name for the game and the true terms of the newbie's discount in the default texts.

REWRITES DEFAULT TEXTS ONLY WHERE NOBODY HAS TOUCHED THEM. The welcome calls the game «Колесо
удачи», as the game itself does, instead of «рулетка»; the newbie's offer and the two timed messages
with the discount say «на одну покупку обычных видео» (services/game_discount.py,
personal_discount.py: one purchase of regular videos, any count) instead of «на первую покупку
видео». A screen's Russian text is changed only while it is still exactly the old default with no
formatting; then its translations that are the old shipped ones, or automatic ones made for the old
text, are removed, so the start-up seed puts in the new shipped ones. A text or a translation the
owner wrote stays as it is. The owner's editor title «Скидка из рулетки» becomes «Скидка из игры»
while it is still that. Running it again changes nothing. The downgrade puts the old Russian texts
back where the new ones are still untouched (the seed of the old code then fills in the old
translations).
"""

import hashlib
import json

from alembic import op
import sqlalchemy as sa

revision = "y2wording"
down_revision = "y1gameprize"
branch_labels = None
depends_on = None

WELCOME = (
    "Здесь закрытый архив приватных видео. В рулетке можно выиграть видео бесплатно — первая попытка уже твоя.",
    "Здесь закрытый архив приватных видео. В Колесе удачи можно выиграть видео бесплатно — первая попытка уже твоя.",
)
OFFER = (
    "Сутки действует скидка 50% на первую покупку видео.",
    "Сутки действует скидка 50% на одну покупку обычных видео.",
)
PING = (
    "дарю тебе личную скидку 50% на первую покупку видео. Она действует сутки.",
    "дарю тебе личную скидку 50% на одну покупку обычных видео. Она действует сутки.",
)
# The shipped translations of the old and the new texts (locales/*.json «screens»), frozen here.
WELCOME_OLD = {
    "ar": "هنا أرشيف مغلق من الفيديوهات الخاصة. في الروليت يمكنك ربح فيديو مجانًا، ومحاولتك الأولى جاهزة.",
    "de": "Hier ist ein geschlossenes Archiv privater Videos. Im Roulette kannst du ein Video gratis gewinnen – dein erster Versuch gehört schon dir.",
    "en": "This is a closed archive of private videos. Spin the roulette to win a video for free – your first try is on us.",
    "es": "Aquí hay un archivo cerrado de vídeos privados. En la ruleta puedes ganar un vídeo gratis: tu primer intento ya es tuyo.",
    "fr": "Voici une archive fermée de vidéos privées. À la roulette, tu peux gagner une vidéo gratuitement : ton premier essai est déjà à toi.",
    "it": "Qui c'è un archivio chiuso di video privati. Alla roulette puoi vincere un video gratis: il tuo primo tentativo è già tuo.",
    "nl": "Hier is een gesloten archief met privévideo's. In de roulette kun je gratis een video winnen: je eerste poging is al van jou.",
    "pl": "To zamknięte archiwum prywatnych wideo. W ruletce możesz wygrać wideo za darmo: pierwsza próba jest już Twoja.",
    "pt": "Aqui está um arquivo fechado de vídeos privados. Na roleta você pode ganhar um vídeo de graça: a sua primeira tentativa já é sua.",
    "tr": "Burası özel videoların kapalı arşivi. Rulette bir videoyu ücretsiz kazanabilirsin: ilk hakkın şimdiden senin.",
    "uk": "Тут закритий архів приватних відео. У рулетці можна виграти відео безкоштовно — перша спроба вже твоя.",
}
WELCOME_NEW = {
    "ar": "هنا أرشيف مغلق من الفيديوهات الخاصة. في عجلة الحظ يمكنك ربح فيديو مجانًا، ومحاولتك الأولى جاهزة.",
    "de": "Hier ist ein geschlossenes Archiv privater Videos. Am Glücksrad kannst du ein Video gratis gewinnen – dein erster Versuch gehört schon dir.",
    "en": "This is a closed archive of private videos. Spin the Wheel of Luck to win a video for free – your first try is on us.",
    "es": "Aquí hay un archivo cerrado de vídeos privados. En la Rueda de la suerte puedes ganar un vídeo gratis: tu primer intento ya es tuyo.",
    "fr": "Voici une archive fermée de vidéos privées. À la Roue de la chance, tu peux gagner une vidéo gratuitement : ton premier essai est déjà à toi.",
    "it": "Qui c'è un archivio chiuso di video privati. Alla Ruota della fortuna puoi vincere un video gratis: il tuo primo tentativo è già tuo.",
    "nl": "Hier is een gesloten archief met privévideo's. Met het Rad van fortuin kun je gratis een video winnen: je eerste poging is al van jou.",
    "pl": "To zamknięte archiwum prywatnych wideo. W Kole fortuny możesz wygrać wideo za darmo: pierwsza próba jest już Twoja.",
    "pt": "Aqui está um arquivo fechado de vídeos privados. Na Roleta da sorte você pode ganhar um vídeo de graça: a sua primeira tentativa já é sua.",
    "tr": "Burası özel videoların kapalı arşivi. Şans Çarkı'nda bir videoyu ücretsiz kazanabilirsin: ilk hakkın şimdiden senin.",
    "uk": "Тут закритий архів приватних відео. У Колесі вдачі можна виграти відео безкоштовно — перша спроба вже твоя.",
}
OFFER_OLD = {
    "ar": "خصم 50% على أول شراء للفيديوهات لمدة 24 ساعة.",
    "de": "24 Stunden lang gilt 50 % Rabatt auf deinen ersten Videokauf.",
    "en": "For 24 hours you get 50% off your first video purchase.",
    "es": "Durante 24 horas tienes un 50 % de descuento en tu primera compra de vídeos.",
    "fr": "Pendant 24 heures, profite de 50 % de réduction sur ton premier achat de vidéos.",
    "it": "Per 24 ore hai il 50% di sconto sul tuo primo acquisto di video.",
    "nl": "24 uur lang krijg je 50% korting op je eerste aankoop van video's.",
    "pl": "Przez 24 godziny masz 50% zniżki na pierwszy zakup filmów.",
    "pt": "Durante 24 horas tens 50% de desconto na tua primeira compra de vídeos.",
    "tr": "24 saat boyunca ilk video alışverişinde %50 indirim seni bekliyor.",
    "uk": "Добу діє знижка 50% на першу покупку відео.",
}
OFFER_NEW = {
    "ar": "خصم 50% على عملية شراء واحدة للفيديوهات العادية لمدة 24 ساعة.",
    "de": "24 Stunden lang gilt 50 % Rabatt auf einen Kauf normaler Videos.",
    "en": "For 24 hours you get 50% off one purchase of regular videos.",
    "es": "Durante 24 horas tienes un 50 % de descuento en una compra de vídeos normales.",
    "fr": "Pendant 24 heures, profite de 50 % de réduction sur un achat de vidéos ordinaires.",
    "it": "Per 24 ore hai il 50% di sconto su un acquisto di video normali.",
    "nl": "24 uur lang krijg je 50% korting op één aankoop van gewone video's.",
    "pl": "Przez 24 godziny masz 50% zniżki na jeden zakup zwykłych filmów.",
    "pt": "Durante 24 horas tens 50% de desconto numa compra de vídeos normais.",
    "tr": "24 saat boyunca normal videoların tek bir alışverişinde %50 indirim seni bekliyor.",
    "uk": "Добу діє знижка 50% на одну покупку звичайних відео.",
}
PING_OLD = {
    "ar": "أهديك خصمًا شخصيًا 50% على أول عملية شراء فيديو. صالح لمدة 24 ساعة.",
    "de": "ich schenke dir 50 % Rabatt auf deinen ersten Videokauf. Er gilt 24 Stunden.",
    "en": "here is your personal 50% off your first video purchase. It lasts 24 hours.",
    "es": "te regalo un descuento personal del 50 % en tu primera compra de vídeos. Dura 24 horas.",
    "fr": "je t'offre une réduction personnelle de 50 % sur ton premier achat de vidéos. Elle dure 24 heures.",
    "it": "ti regalo uno sconto personale del 50% sul primo acquisto di video. Vale 24 ore.",
    "nl": "je krijgt van mij 50% persoonlijke korting op je eerste videoaankoop. Die geldt 24 uur.",
    "pl": "daję ci osobistą zniżkę 50% na pierwszy zakup filmów. Działa przez dobę.",
    "pt": "ofereço-te um desconto pessoal de 50% na primeira compra de vídeos. Dura 24 horas.",
    "tr": "ilk video alışverişine özel %50 indirim hediyem. 24 saat geçerli.",
    "uk": "дарую тобі особисту знижку 50% на першу покупку відео. Вона діє добу.",
}
PING_NEW = {
    "ar": "أهديك خصمًا شخصيًا 50% على عملية شراء واحدة للفيديوهات العادية. صالح لمدة 24 ساعة.",
    "de": "ich schenke dir 50 % Rabatt auf einen Kauf normaler Videos. Er gilt 24 Stunden.",
    "en": "here is your personal 50% off one purchase of regular videos. It lasts 24 hours.",
    "es": "te regalo un descuento personal del 50 % en una compra de vídeos normales. Dura 24 horas.",
    "fr": "je t'offre une réduction personnelle de 50 % sur un achat de vidéos ordinaires. Elle dure 24 heures.",
    "it": "ti regalo uno sconto personale del 50% su un acquisto di video normali. Vale 24 ore.",
    "nl": "je krijgt van mij 50% persoonlijke korting op één aankoop van gewone video's. Die geldt 24 uur.",
    "pl": "daję ci osobistą zniżkę 50% na jeden zakup zwykłych filmów. Działa przez dobę.",
    "pt": "ofereço-te um desconto pessoal de 50% numa compra de vídeos normais. Dura 24 horas.",
    "tr": "normal videoların tek bir alışverişine özel %50 indirim hediyem. 24 saat geçerli.",
    "uk": "дарую тобі особисту знижку 50% на одну покупку звичайних відео. Вона діє добу.",
}
# Screen key -> (old Russian text, new one, old shipped translations, new ones).
TEXTS = {
    "welcome": (*WELCOME, WELCOME_OLD, WELCOME_NEW),
    "newbie_offer": (*OFFER, OFFER_OLD, OFFER_NEW),
    "ping_no_luck": (*PING, PING_OLD, PING_NEW),
    "ping_luck_discount": (*PING, PING_OLD, PING_NEW),
}
TITLE = ("game_discount", "Скидка из рулетки", "Скидка из игры")


def _hash(text: str) -> str:
    """Frozen copy of services/i18n.source_hash for a text with no formatting."""
    raw = json.dumps([text, []], sort_keys=True, ensure_ascii=False)
    return hashlib.sha1(raw.encode(), usedforsecurity=False).hexdigest()[:12]


def _stale(value: object, shipped: str | None, src: str) -> bool:
    """A translation of the old text that nobody wrote by hand: the shipped one or an automatic
    one made for it."""
    if not isinstance(value, dict):
        return value == shipped
    if value.get("manual"):
        return False
    return value.get("text") == shipped or value.get("src") == src


def _rewrite(bind, key: str, old: str, new: str, shipped: dict[str, str]) -> None:
    row = bind.execute(
        sa.text('SELECT id, text, entities, texts FROM screens WHERE "key" = :k'), {"k": key}
    ).first()
    if row is None or row.text != old or json.loads(row.entities or "[]"):
        return
    texts = json.loads(row.texts or "{}")
    if isinstance(texts, dict):
        src = _hash(old)
        texts = {
            lang: value
            for lang, value in texts.items()
            if not _stale(value, shipped.get(lang), src)
        }
    bind.execute(
        sa.text("UPDATE screens SET text = :text, texts = :texts WHERE id = :id"),
        {"text": new, "texts": json.dumps(texts), "id": row.id},
    )


def _title(bind, old: str, new: str) -> None:
    bind.execute(
        sa.text('UPDATE screens SET title = :new WHERE "key" = :k AND title = :old'),
        {"new": new, "k": TITLE[0], "old": old},
    )


def upgrade() -> None:
    bind = op.get_bind()
    for key, (old, new, old_shipped, _) in TEXTS.items():
        _rewrite(bind, key, old, new, old_shipped)
    _title(bind, TITLE[1], TITLE[2])


def downgrade() -> None:
    bind = op.get_bind()
    for key, (old, new, _, new_shipped) in TEXTS.items():
        _rewrite(bind, key, new, old, new_shipped)
    _title(bind, TITLE[2], TITLE[1])
