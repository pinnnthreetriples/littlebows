"""Persistent support screens; preserve owner customizations and manual translations.

Revision ID: s2supportscreen
Revises: s1supportcore
"""

import json
from collections import Counter

from alembic import op
import sqlalchemy as sa

revision = "s2supportscreen"
down_revision = "s1supportcore"
branch_labels = None
depends_on = None

SCREENS = {'support': {'title': 'Поддержка',
             'text': '💬 Поддержка\n'
                     '\n'
                     'Здесь можно задать вопрос. Ответ придёт в этот бот, а переписка сохранится в '
                     'этом разделе.',
             'rows': [[{'text': '✍️ Задать вопрос',
                        'action': 'sys:support_write',
                        'style': None,
                        'icon': None}],
                      [{'text': '📜 История',
                        'action': 'sys:support_history',
                        'style': None,
                        'icon': None}],
                      [{'text': 'Сообщения',
                        'action': 'slot:support_entries',
                        'style': None,
                        'icon': None}],
                      [{'text': '🔄 Обновить',
                        'action': 'sys:support',
                        'style': None,
                        'icon': None}],
                      [{'text': '🏠 Главное меню',
                        'action': 'screen:main',
                        'style': 'danger',
                        'icon': '5249324237650414347'}]]},
 'support_write': {'title': 'Поддержка: задать вопрос',
                   'text': 'Напишите вопрос. Можно отправить несколько сообщений, фото, видео или '
                           'файл. Когда закончите, нажмите «Готово».\n'
                           '\n'
                           'Отправленные сообщения сохраняются в поддержке. Исправление можно '
                           'отправить следующим сообщением.',
                   'rows': [[{'text': '✅ Готово',
                              'action': 'sys:support',
                              'style': None,
                              'icon': None}],
                            [{'text': 'Отмена',
                              'action': 'sys:support',
                              'style': 'danger',
                              'icon': '5249324237650414347'}]]},
 'support_sent': {'title': 'Поддержка: сообщение принято',
                  'text': '✅ Сообщение сохранено и передано в поддержку. Можно отправить ещё '
                          'сообщение или нажать «Готово».',
                  'rows': [[{'text': '✅ Готово',
                             'action': 'sys:support',
                             'style': None,
                             'icon': None}],
                           [{'text': '⬅️ К переписке',
                             'action': 'sys:support',
                             'style': 'danger',
                             'icon': '5249324237650414347'}]]},
 'support_history': {'title': 'Поддержка: история',
                     'text': '📜 Переписка с поддержкой',
                     'rows': [[{'text': 'Сообщения',
                                'action': 'slot:support_entries',
                                'style': None,
                                'icon': None}],
                              [{'text': 'Листание',
                                'action': 'slot:support_pages',
                                'style': None,
                                'icon': None}],
                              [{'text': '✍️ Задать вопрос',
                                'action': 'sys:support_write',
                                'style': None,
                                'icon': None}],
                              [{'text': '⬅️ К переписке',
                                'action': 'sys:support',
                                'style': 'danger',
                                'icon': '5249324237650414347'}]]},
 'support_entry': {'title': 'Поддержка: сообщение',
                   'text': '💬 Сообщение переписки',
                   'rows': [[{'text': 'Содержимое',
                              'action': 'slot:support_content',
                              'style': None,
                              'icon': None}],
                            [{'text': '⬅️ К переписке',
                              'action': 'sys:support',
                              'style': 'danger',
                              'icon': '5249324237650414347'}]]},
 'support_switch': {'title': 'Поддержка: переключение ввода',
                    'text': 'Сейчас вы вводите данные в другом разделе. Перейти в поддержку? '
                            'Предыдущий ввод будет завершён. Уже выполненные действия сохранятся.',
                    'rows': [[{'text': 'Перейти в поддержку',
                               'action': 'sys:support_confirm',
                               'style': None,
                               'icon': None}],
                             [{'text': 'Остаться',
                               'action': 'sys:support_stay',
                               'style': 'danger',
                               'icon': '5249324237650414347'}]]},
 'support_stay': {'title': 'Поддержка: продолжить ввод',
                  'text': 'Вы остались в предыдущем разделе. Продолжите ввод или нажмите /cancel, '
                          'чтобы выйти.',
                  'rows': []},
 'support_error': {'title': 'Поддержка: ошибка',
                   'text': 'Сообщение не принято. Исправьте его и отправьте ещё раз.',
                   'rows': [[{'text': '✅ Готово',
                              'action': 'sys:support',
                              'style': None,
                              'icon': None}],
                            [{'text': '⬅️ К переписке',
                              'action': 'sys:support',
                              'style': 'danger',
                              'icon': '5249324237650414347'}]]}}

LEGACY = {'ar': {'support': 'أرسل سؤالك أو صورة أو فيديو في رسالة واحدة. /cancel للإلغاء.',
        'support_sent': '✅ تم إرسال الرسالة. سيصلك الرد في تيليجرام.'},
 'de': {'support': 'Sende deine Frage, ein Foto oder Video in einer Nachricht. /cancel zum '
                   'Abbrechen.',
        'support_sent': '✅ Nachricht gesendet. Die Antwort kommt zu dir in Telegram.'},
 'en': {'support': 'Send your question, photo or video in one message. /cancel to cancel.',
        'support_sent': '✅ Message sent. The reply will come to you in Telegram.'},
 'es': {'support': 'Envía tu pregunta, foto o vídeo en un solo mensaje. /cancel para cancelar.',
        'support_sent': '✅ Mensaje enviado. La respuesta te llegará por Telegram.'},
 'fr': {'support': 'Envoyez votre question, une photo ou une vidéo en un seul message. /cancel '
                   'pour annuler.',
        'support_sent': '✅ Message envoyé. La réponse vous arrivera sur Telegram.'},
 'it': {'support': 'Invia la tua domanda, foto o video in un unico messaggio. /cancel per '
                   'annullare.',
        'support_sent': '✅ Messaggio inviato. La risposta arriverà su Telegram.'},
 'nl': {'support': 'Stuur je vraag, foto of video in één bericht. /cancel om te annuleren.',
        'support_sent': '✅ Bericht verzonden. Het antwoord komt naar je toe in Telegram.'},
 'pl': {'support': 'Wyślij pytanie, zdjęcie lub film w jednej wiadomości. /cancel — anuluj.',
        'support_sent': '✅ Wiadomość wysłana. Odpowiedź przyjdzie do Ciebie w Telegramie.'},
 'pt': {'support': 'Envie sua pergunta, foto ou vídeo em uma única mensagem. /cancel para '
                   'cancelar.',
        'support_sent': '✅ Mensagem enviada. A resposta chegará a você no Telegram.'},
 'tr': {'support': 'Sorunuzu, fotoğrafınızı veya videonuzu tek mesajla gönderin. /cancel — iptal.',
        'support_sent': "✅ Mesaj gönderildi. Yanıt size Telegram'da gelecek."},
 'uk': {'support': 'Надішли питання, фото або відео одним повідомленням. /cancel — скасувати.',
        'support_sent': '✅ Повідомлення надіслано. Відповідь прийде вам у Telegram.'}}

OLD_TEXTS = {
    "support": "Отправь вопрос, фото или видео одним сообщением. /cancel — отмена.",
    "support_sent": "✅ Сообщение отправлено. Ответ придёт вам в Telegram.",
}


def _screen(bind, key, spec):
    row = bind.execute(sa.text('SELECT id, text, texts FROM screens WHERE "key" = :key'),
                       {"key": key}).first()
    if row is None:
        bind.execute(sa.text('INSERT INTO screens ("key", title, text, entities, texts) '
                             'VALUES (:key, :title, :text, :entities, :texts)'),
                     {"key": key, "title": spec["title"], "text": spec["text"],
                      "entities": "[]", "texts": "{}"})
        return bind.execute(sa.text('SELECT id FROM screens WHERE "key" = :key'),
                            {"key": key}).scalar_one()
    if row.text == OLD_TEXTS.get(key):
        texts = json.loads(row.texts or "{}")
        texts = {lang: entry for lang, entry in texts.items()
                 if entry.get("text") != LEGACY.get(lang, {}).get(key)}
        bind.execute(sa.text('UPDATE screens SET text = :text, entities = :entities, '
                             'texts = :texts WHERE id = :id'),
                     {"id": row.id, "text": spec["text"], "entities": "[]",
                      "texts": json.dumps(texts, ensure_ascii=False)})
    return row.id


def _buttons(bind, screen_id, spec):
    current = bind.execute(sa.text('SELECT action, row FROM buttons WHERE screen_id = :id'),
                           {"id": screen_id}).all()
    actions = Counter(row.action for row in current)
    wanted = Counter()
    offset = max((row.row for row in current), default=-1) + 1
    for row_no, row in enumerate(spec["rows"]):
        for pos, button in enumerate(row):
            wanted[button["action"]] += 1
            if actions[button["action"]] >= wanted[button["action"]]:
                continue
            bind.execute(sa.text('INSERT INTO buttons '
                '(screen_id, row, pos, text, action, style, icon_emoji_id, visible, texts) '
                'VALUES (:id, :row, :pos, :text, :action, :style, :icon, 1, :texts)'),
                {"id": screen_id, "row": offset + row_no, "pos": pos,
                 "text": button["text"], "action": button["action"],
                 "style": button["style"], "icon": button.get("icon"), "texts": "{}"})
            actions[button["action"]] += 1


def upgrade():
    bind = op.get_bind()
    for key, spec in SCREENS.items():
        _buttons(bind, _screen(bind, key, spec), spec)


def downgrade():
    """Keep historical support screens and owner edits when rolling back code."""
