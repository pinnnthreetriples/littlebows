"""«Купили за месяц», «В наличии» and «Выдача» in the text of the regular videos screen.

REWRITES ONE TEXT. The text of «videos_regular» gets the three lines (with the owner's numbers as
{bought} and {stock}, services/video_counts.py) only when it is still exactly the old default with
no formatting; then each translation in its `texts` that equals the old shipped one of its language
is removed, so the start-up seed fills in the new one. A text the owner edited, and a translation
the owner changed, stay. Nothing is added when the database is not seeded yet: the start-up seed
makes the screen with the new text. The downgrade puts the old text back only where it is still
exactly the new default, and drops the new shipped translations, so the older seed fills in its
own again.
"""

import json

from alembic import op
import sqlalchemy as sa

revision = "u8videocounts"
down_revision = "u7scenarios"
branch_labels = None
depends_on = None

OLD = "🎬 Купить видео\n\nВ нашем архиве 5000+ уникальных видео.\n\nВыберите количество:"
NEW = (
    "🎬 Купить видео\n\nВ нашем архиве 5000+ уникальных видео.\n\n"
    "Купили за месяц: {bought}\nВ наличии: {stock}\nВыдача: сразу после успешной оплаты"
    "\n\nВыберите количество:"
)
# The shipped translations of the old text (locales/*.json), frozen here.
OLD_TRANSLATIONS = {
    "ar": "🎬 شراء فيديوهات\n\nيضم أرشيفنا أكثر من 5000 فيديو فريد.\n\nاختر العدد:",
    "de": "🎬 Videos kaufen\n\nIn unserem Archiv sind über 5000 einzigartige Videos.\n\nWählen Sie die Anzahl:",
    "en": "🎬 Buy videos\n\nOur archive holds 5000+ unique videos.\n\nChoose how many:",
    "es": "🎬 Comprar vídeos\n\nNuestro archivo tiene más de 5000 vídeos únicos.\n\nElige la cantidad:",
    "fr": "🎬 Acheter des vidéos\n\nNotre archive compte plus de 5000 vidéos uniques.\n\nChoisissez la quantité :",
    "it": "🎬 Acquista video\n\nNel nostro archivio ci sono oltre 5000 video unici.\n\nScegli la quantità:",
    "nl": "🎬 Video's kopen\n\nOns archief bevat meer dan 5000 unieke video's.\n\nKies het aantal:",
    "pl": "🎬 Kup wideo\n\nW naszym archiwum jest ponad 5000 unikalnych filmów.\n\nWybierz liczbę:",
    "pt": "🎬 Comprar vídeos\n\nNosso arquivo tem mais de 5000 vídeos únicos.\n\nEscolha a quantidade:",
    "tr": "🎬 Video satın al\n\nArşivimizde 5000'den fazla benzersiz video var.\n\nAdet seçin:",
    "uk": "🎬 Купити відео\n\nУ нашому архіві понад 5000 унікальних відео.\n\nОберіть кількість:",
}

# The shipped translations of the new text, frozen here: the downgrade takes them away.
NEW_TRANSLATIONS = {
    "ar": "🎬 شراء فيديوهات\n\nيضم أرشيفنا أكثر من 5000 فيديو فريد.\n\nتم شراؤها هذا الشهر: {bought}\nالمتوفر: {stock}\nالتسليم: فور نجاح الدفع\n\nاختر العدد:",
    "de": "🎬 Videos kaufen\n\nIn unserem Archiv sind über 5000 einzigartige Videos.\n\nDiesen Monat gekauft: {bought}\nVerfügbar: {stock}\nLieferung: sofort nach erfolgreicher Zahlung\n\nWählen Sie die Anzahl:",
    "en": "🎬 Buy videos\n\nOur archive holds 5000+ unique videos.\n\nBought this month: {bought}\nIn stock: {stock}\nDelivery: right after a successful payment\n\nChoose how many:",
    "es": "🎬 Comprar vídeos\n\nNuestro archivo tiene más de 5000 vídeos únicos.\n\nComprados este mes: {bought}\nDisponibles: {stock}\nEntrega: justo después de un pago correcto\n\nElige la cantidad:",
    "fr": "🎬 Acheter des vidéos\n\nNotre archive compte plus de 5000 vidéos uniques.\n\nAchetées ce mois-ci : {bought}\nEn stock : {stock}\nLivraison : dès que le paiement est validé\n\nChoisissez la quantité :",
    "it": "🎬 Acquista video\n\nNel nostro archivio ci sono oltre 5000 video unici.\n\nAcquistati questo mese: {bought}\nDisponibili: {stock}\nConsegna: subito dopo il pagamento riuscito\n\nScegli la quantità:",
    "nl": "🎬 Video's kopen\n\nOns archief bevat meer dan 5000 unieke video's.\n\nDeze maand gekocht: {bought}\nOp voorraad: {stock}\nLevering: direct na een geslaagde betaling\n\nKies het aantal:",
    "pl": "🎬 Kup wideo\n\nW naszym archiwum jest ponad 5000 unikalnych filmów.\n\nKupiono w tym miesiącu: {bought}\nDostępne: {stock}\nWydanie: od razu po udanej płatności\n\nWybierz liczbę:",
    "pt": "🎬 Comprar vídeos\n\nNosso arquivo tem mais de 5000 vídeos únicos.\n\nComprados este mês: {bought}\nEm estoque: {stock}\nEntrega: logo após o pagamento aprovado\n\nEscolha a quantidade:",
    "tr": "🎬 Video satın al\n\nArşivimizde 5000'den fazla benzersiz video var.\n\nBu ay satın alınan: {bought}\nStokta: {stock}\nTeslimat: başarılı ödemeden hemen sonra\n\nAdet seçin:",
    "uk": "🎬 Купити відео\n\nУ нашому архіві понад 5000 унікальних відео.\n\nКупили за місяць: {bought}\nВ наявності: {stock}\nВидача: одразу після успішної оплати\n\nОберіть кількість:",
}


def _replace(old: str, new: str, translations: dict[str, str]) -> None:
    bind = op.get_bind()
    row = bind.execute(
        sa.text("SELECT id, text, entities, texts FROM screens WHERE \"key\" = 'videos_regular'")
    ).first()
    if row is None or row.text != old or json.loads(row.entities or "[]"):
        return
    texts = json.loads(row.texts or "{}")
    kept = {
        lang: value
        for lang, value in texts.items()
        if (value.get("text") if isinstance(value, dict) else value) != translations.get(lang)
    }
    bind.execute(
        sa.text("UPDATE screens SET text = :text, texts = :texts WHERE id = :id"),
        {"text": new, "texts": json.dumps(kept), "id": row.id},
    )


def upgrade() -> None:
    _replace(OLD, NEW, OLD_TRANSLATIONS)


def downgrade() -> None:
    _replace(NEW, OLD, NEW_TRANSLATIONS)
