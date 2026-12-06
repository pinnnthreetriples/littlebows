"""«Купили за месяц», «В наличии» and «Выдача» for a regular videos screen the owner edited.

REWRITES ONE TEXT, BY ADDING AT ITS END ONLY. u8videocounts put the three lines only into the
untouched default text; a text the owner had edited got none, so the buyer saw no numbers. Here the
text of «videos_regular» that has neither {bought} nor {stock} gets a blank line and the three lines
appended at its end, and so does each of its translations in `texts` with the lines in that
language (a language with no shipped lines is left as it is). What was there is not changed, and
the formatting stays where it was: nothing is inserted before it. A translation made for the old
Russian text is marked as made for the new one, so it stays the owner's or the automatic one as
before. A text that already has a placeholder is left alone; running it again changes nothing. The
downgrade takes the lines away only where a text still ends exactly with them.
"""

import hashlib
import json

from alembic import op
import sqlalchemy as sa

revision = "v1countstail"
down_revision = "u9newbieoffer"
branch_labels = None
depends_on = None

BLOCK = "Купили за месяц: {bought}\nВ наличии: {stock}\nВыдача: сразу после успешной оплаты"
# The same lines of the shipped translations (u8videocounts NEW_TRANSLATIONS), frozen here.
BLOCKS = {
    "ar": "تم شراؤها هذا الشهر: {bought}\nالمتوفر: {stock}\nالتسليم: فور نجاح الدفع",
    "de": "Diesen Monat gekauft: {bought}\nVerfügbar: {stock}\nLieferung: sofort nach erfolgreicher Zahlung",
    "en": "Bought this month: {bought}\nIn stock: {stock}\nDelivery: right after a successful payment",
    "es": "Comprados este mes: {bought}\nDisponibles: {stock}\nEntrega: justo después de un pago correcto",
    "fr": "Achetées ce mois-ci : {bought}\nEn stock : {stock}\nLivraison : dès que le paiement est validé",
    "it": "Acquistati questo mese: {bought}\nDisponibili: {stock}\nConsegna: subito dopo il pagamento riuscito",
    "nl": "Deze maand gekocht: {bought}\nOp voorraad: {stock}\nLevering: direct na een geslaagde betaling",
    "pl": "Kupiono w tym miesiącu: {bought}\nDostępne: {stock}\nWydanie: od razu po udanej płatności",
    "pt": "Comprados este mês: {bought}\nEm estoque: {stock}\nEntrega: logo após o pagamento aprovado",
    "tr": "Bu ay satın alınan: {bought}\nStokta: {stock}\nTeslimat: başarılı ödemeden hemen sonra",
    "uk": "Купили за місяць: {bought}\nВ наявності: {stock}\nВидача: одразу після успішної оплати",
}
GAP = "\n\n"


def _hash(text: str, entities: list) -> str:
    """Frozen copy of services/i18n.source_hash: what a translation's "src" names."""
    raw = json.dumps([text, entities or []], sort_keys=True, ensure_ascii=False)
    return hashlib.sha1(raw.encode(), usedforsecurity=False).hexdigest()[:12]


def _added(text: str, block: str) -> str | None:
    if "{bought}" in text or "{stock}" in text:
        return None
    return text + GAP + block


def _removed(text: str, block: str) -> str | None:
    return text[: -len(GAP + block)] if text.endswith(GAP + block) else None


def _change(change) -> None:
    bind = op.get_bind()
    row = bind.execute(
        sa.text("SELECT id, text, entities, texts FROM screens WHERE \"key\" = 'videos_regular'")
    ).first()
    if row is None or not isinstance(row.text, str):
        return
    text = change(row.text, BLOCK)
    if text is None:
        return
    entities = json.loads(row.entities or "[]")
    old_src, new_src = _hash(row.text, entities), _hash(text, entities)
    texts = json.loads(row.texts or "{}")
    if not isinstance(texts, dict):  # "null" or "[]": no translations, and they stay as stored
        bind.execute(
            sa.text("UPDATE screens SET text = :text WHERE id = :id"), {"text": text, "id": row.id}
        )
        return
    for lang, value in texts.items():
        own = value.get("text") if isinstance(value, dict) else value
        new = change(own, BLOCKS[lang]) if lang in BLOCKS and isinstance(own, str) else None
        if new is None:
            continue
        if not isinstance(value, dict):
            texts[lang] = new
            continue
        texts[lang] = {**value, "text": new}
        if value.get("src") == old_src:
            texts[lang]["src"] = new_src
    bind.execute(
        sa.text("UPDATE screens SET text = :text, texts = :texts WHERE id = :id"),
        {"text": text, "texts": json.dumps(texts), "id": row.id},
    )


def upgrade() -> None:
    _change(_added)


def downgrade() -> None:
    _change(_removed)
