// Brings src/i18n/*.ts to the typography review (docs/review/polish/13-typography/TEXTS.md).
// Run from prototypes/minigames-next:  node tools/polish/texts-apply.mjs [--tries-words]
// It rewrites the listed keys per language, adds the feed.* keys and puts non-breaking spaces (written as  ).
// Safe to run twice: every step is idempotent.
import fs from "node:fs";

const DIR = "src/i18n/";
const LANGS = ["ru", "en", "de", "es", "fr", "it", "nl", "pl", "pt", "tr", "uk", "ar"];
const NB = " ";
const nb = (s) => s.replace(/~/g, NB);

/** per language: key → new text (`~` is a non-breaking space) */
const SET = {
  ru: {
    "home.stars": "Звёзды на счёте",
    "home.forPrice": "{price} ★",
    "home.soon": "Эта игра скоро откроется",
    "win.videosWait": "Видео уже в сундуке",
    "win.triesTotal": "Теперь попыток: {n}",
    "win.starsTotal": "На счёте: {n}",
    "win.triesThere": "Попытки уже на счёте",
    "win.starsThere": "Звёзды уже на счёте",
    "win.burnsIn": "Действует ещё",
    "chest.tapToOpen": "Нажми на сундук",
    "room.sellForKey": "Продай видео из сундука — за каждое получишь ключ.",
    "sheets.keyRest": "из сундука — за каждое получишь",
    "lure.line": "За дверью — колесо, где разыгрывают звёзды.",
    "lure.step3": "Выиграй звёзды",
    "almost.noStars": "НЕ ХВАТАЕТ ЗВЁЗД",
    "almost.left": "Ещё не хватает",
    "sheets.almostLeft": "— ещё не хватает",
    "sheets.payShort": "не хватает",
    "sheets.starsBtn": "ПЛАТИТЬ {stars} ★",
    "shop.payCrypto": "Криптой — ${usd}",
    "sheets.cryptoCap": "КРИПТОЙ — ${usd}",
    "topup.note": "Оплата в Telegram — звёзды придут сразу.",
    "offer.note": "Скидка на одну покупку обычных видео. Действует, пока идёт таймер.",
    "offer.left": "Действует ещё {time}",
    "profile.stars": "звёзды на счёте",
    "net.check": "Проверь интернет и попробуй ещё раз",
    "net.error": "Нет связи. Попробуй ещё раз",
    "down.emptyText": "Призы закончились. Загляни позже.",
    "down.auth": "Открой игру из бота",
    "pay.get": "Ты получишь",
    "editor.enter": "Введи число",
    "feed.player": "Игрок",
    "feed.videos": "{who}: {n, plural, one {# видео} few {# видео} many {# видео} other {# видео}}",
    "feed.tries": "{who}: {n, plural, one {# попытка} few {# попытки} many {# попыток} other {# попытки}}",
    "feed.discount": "{who}: скидка~{n}%",
    "feed.stars": "{who}: +{n} ★ в секретной комнате",
    "feed.keys": "{who}: {n, plural, one {# ключ} few {# ключа} many {# ключей} other {# ключа}}",
  },
  en: {
    "home.soon": "This game opens soon",
    "win.videosWait": "Now in your chest",
    "win.triesTotal": "Spins now: {n}",
    "win.starsTotal": "On your account: {n}",
    "win.burnsIn": "Valid for",
    "chest.tapToOpen": "Tap the chest",
    "room.sellForKey": "Sell a video from the chest — each one gives you a key.",
    "sheets.keyRest": "from the chest — each one gives you a",
    "lure.line": "Behind the door — a wheel where stars are up for grabs.",
    "lure.step3": "Win stars",
    "almost.noStars": "NOT ENOUGH STARS",
    "almost.left": "Still short",
    "sheets.almostLeft": "— still short",
    "sheets.payShort": "short by",
    "topup.note": "Pay in Telegram — the stars arrive right away.",
    "offer.note": "A discount on one purchase of regular videos. Valid while the timer runs.",
    "offer.left": "Valid for {time}",
    "feed.player": "Player",
    "feed.videos": "{who}: {n, plural, one {# video} other {# videos}}",
    "feed.tries": "{who}: {n, plural, one {# spin} other {# spins}}",
    "feed.discount": "{who}: {n}% off",
    "feed.stars": "{who}: +{n} ★ in the secret room",
    "feed.keys": "{who}: {n, plural, one {# key} other {# keys}}",
  },
  de: {
    "home.offerTitle": "RABATT −{pct}%",
    "home.soon": "Dieses Spiel öffnet bald",
    "win.videosWait": "Jetzt in deiner Truhe",
    "win.triesTotal": "Drehungen jetzt: {n}",
    "win.starsTotal": "Auf deinem Konto: {n}",
    "win.burnsIn": "Gilt noch",
    "chest.tapToOpen": "Tippe auf die Truhe",
    "room.sellForKey": "Verkaufe ein Video aus der Truhe — für jedes gibt es einen Schlüssel.",
    "sheets.keyRest": "aus der Truhe — für jedes bekommst du einen",
    "lure.line": "Hinter der Tür wartet ein Rad, an dem Sterne verlost werden.",
    "lure.step2": "Verkaufen: Schlüssel",
    "lure.step3": "Gewinne Sterne",
    "almost.noStars": "STERNE FEHLEN",
    "almost.left": "Noch nicht genug",
    "sheets.almostLeft": "— noch nicht genug",
    "sheets.payShort": "fehlt",
    "topup.note": "Zahlung in Telegram — die Sterne kommen sofort.",
    "offer.note": "Rabatt auf einen Kauf normaler Videos. Gilt, solange der Timer läuft.",
    "offer.left": "Gilt noch {time}",
    "feed.player": "Spieler",
    "feed.videos": "{who}: {n, plural, one {# Video} other {# Videos}}",
    "feed.tries": "{who}: {n, plural, one {# Drehung} other {# Drehungen}}",
    "feed.discount": "{who}: {n}% Rabatt",
    "feed.stars": "{who}: +{n} ★ im Geheimraum",
    "feed.keys": "{who}: {n, plural, one {# Schlüssel} other {# Schlüssel}}",
  },
  es: {
    "home.offerTitle": "DTO. −{pct}%",
    "home.soon": "Este juego se abrirá pronto",
    "win.videosWait": "Ya en tu cofre",
    "win.triesTotal": "Giros ahora: {n}",
    "win.starsTotal": "En tu cuenta: {n}",
    "win.burnsIn": "Válido durante",
    "chest.tapToOpen": "Toca el cofre",
    "room.sellForKey": "Vende un vídeo del cofre: cada uno te da una llave.",
    "sheets.keyRest": "del cofre — por cada uno recibes una",
    "lure.line": "Tras la puerta hay una rueda donde se sortean estrellas.",
    "lure.step3": "Gana estrellas",
    "almost.noStars": "FALTAN ESTRELLAS",
    "almost.left": "Aún no alcanza",
    "sheets.almostLeft": "— aún no alcanza",
    "sheets.payShort": "falta",
    "topup.note": "Pago en Telegram: las estrellas llegan al instante.",
    "offer.note": "Descuento en una compra de vídeos normales. Vale mientras corra el temporizador.",
    "offer.left": "Válido {time} más",
    "feed.player": "Jugador",
    "feed.videos": "{who}: {n, plural, one {# vídeo} other {# vídeos}}",
    "feed.tries": "{who}: {n, plural, one {# giro} other {# giros}}",
    "feed.discount": "{who}: {n}% de descuento",
    "feed.stars": "{who}: +{n} ★ en la sala secreta",
    "feed.keys": "{who}: {n, plural, one {# llave} other {# llaves}}",
  },
  fr: {
    "home.offerTitle": "RÉDUC. −{pct} %",
    "home.soon": "Ce jeu ouvrira bientôt",
    "win.videosWait": "Déjà dans ton coffre",
    "win.triesTotal": "Tours maintenant : {n}",
    "win.starsTotal": "Sur ton compte : {n}",
    "win.burnsIn": "Valable encore",
    "chest.tapToOpen": "Touche le coffre",
    "room.sellForKey": "Vends une vidéo du coffre : chacune te donne une clé.",
    "sheets.keyRest": "du coffre — chacune te rapporte une",
    "lure.line": "Derrière la porte : une roue où l'on peut gagner des étoiles.",
    "lure.step3": "Gagne des étoiles",
    "almost.noStars": "IL FAUT DES ÉTOILES",
    "almost.left": "Pas encore assez",
    "sheets.almostLeft": "— pas encore assez",
    "sheets.payShort": "manque",
    "topup.note": "Paiement dans Telegram : les étoiles arrivent aussitôt.",
    "offer.note": "Réduction sur un achat de vidéos standard. Valable tant que le minuteur tourne.",
    "offer.left": "Valable encore {time}",
    "editor.enter": "Saisis un nombre",
    "feed.player": "Joueur",
    "feed.videos": "{who} : {n, plural, one {# vidéo} other {# vidéos}}",
    "feed.tries": "{who} : {n, plural, one {# tour} other {# tours}}",
    "feed.discount": "{who} : réduction de {n} %",
    "feed.stars": "{who} : +{n} ★ dans la salle secrète",
    "feed.keys": "{who} : {n, plural, one {# clé} other {# clés}}",
  },
  it: {
    "home.offerTitle": "SCONTO −{pct}%",
    "home.soon": "Questo gioco aprirà presto",
    "win.videosWait": "Già nel tuo forziere",
    "win.triesTotal": "Giri adesso: {n}",
    "win.starsTotal": "Sul tuo conto: {n}",
    "win.burnsIn": "Valido ancora",
    "chest.tapToOpen": "Tocca il forziere",
    "room.sellForKey": "Vendi un video dal forziere: ognuno ti dà una chiave.",
    "sheets.keyRest": "dal forziere — per ognuno ricevi una",
    "lure.line": "Dietro la porta c'è una ruota dove puoi vincere stelle.",
    "lure.step3": "Vinci stelle",
    "almost.noStars": "MANCANO STELLE",
    "almost.left": "Non ancora abbastanza",
    "sheets.almostLeft": "— non ancora abbastanza",
    "sheets.payShort": "manca",
    "topup.note": "Pagamento in Telegram: le stelle arrivano subito.",
    "offer.note": "Sconto su un acquisto di video normali. Vale finché il timer corre.",
    "offer.left": "Valido ancora {time}",
    "feed.player": "Giocatore",
    "feed.videos": "{who}: {n, plural, one {# video} other {# video}}",
    "feed.tries": "{who}: {n, plural, one {# giro} other {# giri}}",
    "feed.discount": "{who}: sconto del {n}%",
    "feed.stars": "{who}: +{n} ★ nella stanza segreta",
    "feed.keys": "{who}: {n, plural, one {# chiave} other {# chiavi}}",
  },
  nl: {
    "home.offerTitle": "KORTING −{pct}%",
    "home.soon": "Dit spel gaat binnenkort open",
    "win.videosWait": "Nu in je kist",
    "win.triesTotal": "Spins nu: {n}",
    "win.starsTotal": "Op je rekening: {n}",
    "win.burnsIn": "Nog geldig",
    "chest.tapToOpen": "Tik op de kist",
    "room.sellForKey": "Verkoop een video uit de kist — elke video levert een sleutel op.",
    "sheets.keyRest": "uit de kist — voor elke krijg je een",
    "lure.line": "Achter de deur staat een rad waar je sterren kunt winnen.",
    "lure.step3": "Win sterren",
    "almost.noStars": "TE WEINIG STERREN",
    "almost.left": "Nog niet genoeg",
    "sheets.almostLeft": "— nog niet genoeg",
    "sheets.payShort": "tekort",
    "topup.note": "Betaal in Telegram — de sterren komen direct.",
    "offer.note": "Korting op één aankoop van gewone video’s. Geldig zolang de timer loopt.",
    "offer.left": "Nog geldig: {time}",
    "feed.player": "Speler",
    "feed.videos": "{who}: {n, plural, one {# video} other {# video’s}}",
    "feed.tries": "{who}: {n, plural, one {# spin} other {# spins}}",
    "feed.discount": "{who}: {n}% korting",
    "feed.stars": "{who}: +{n} ★ in de geheime kamer",
    "feed.keys": "{who}: {n, plural, one {# sleutel} other {# sleutels}}",
  },
  pl: {
    "home.offerTitle": "RABAT −{pct}%",
    "home.soon": "Ta gra wkrótce się otworzy",
    "win.videosWait": "Już w twojej skrzyni",
    "win.triesTotal": "Teraz prób: {n}",
    "win.starsTotal": "Na koncie: {n}",
    "win.burnsIn": "Ważne jeszcze",
    "chest.tapToOpen": "Dotknij skrzyni",
    "room.sellForKey": "Sprzedaj film ze skrzyni — za każdy dostaniesz klucz.",
    "sheets.keyRest": "ze skrzyni — za każdy dostaniesz",
    "lure.line": "Za drzwiami jest koło, na którym można wygrać gwiazdki.",
    "lure.step3": "Wygraj gwiazdki",
    "almost.noStars": "BRAKUJE GWIAZDEK",
    "almost.left": "Jeszcze brakuje",
    "sheets.almostLeft": "— jeszcze brakuje",
    "sheets.payShort": "brakuje",
    "topup.note": "Płatność w Telegramie — gwiazdki wpadną od razu.",
    "offer.note": "Rabat na jeden zakup zwykłych filmów. Ważny, dopóki trwa odliczanie.",
    "offer.left": "Ważne jeszcze {time}",
    "feed.player": "Gracz",
    "feed.videos": "{who}: {n, plural, one {# film} few {# filmy} many {# filmów} other {# filmu}}",
    "feed.tries": "{who}: {n, plural, one {# próba} few {# próby} many {# prób} other {# próby}}",
    "feed.discount": "{who}: rabat {n}%",
    "feed.stars": "{who}: +{n} ★ w tajnym pokoju",
    "feed.keys": "{who}: {n, plural, one {# klucz} few {# klucze} many {# kluczy} other {# klucza}}",
  },
  pt: {
    "home.soon": "Este jogo abre em breve",
    "win.videosWait": "Já no seu baú",
    "win.triesTotal": "Giros agora: {n}",
    "win.starsTotal": "Na sua conta: {n}",
    "win.burnsIn": "Válido por mais",
    "chest.tapToOpen": "Toque no baú",
    "room.sellForKey": "Venda um vídeo do baú — cada um dá uma chave.",
    "sheets.keyRest": "do baú — por cada um você ganha uma",
    "lure.line": "Atrás da porta há uma roda onde se ganham estrelas.",
    "lure.step3": "Ganhe estrelas",
    "almost.noStars": "FALTAM ESTRELAS",
    "almost.left": "Ainda não é o bastante",
    "sheets.almostLeft": "— ainda não é o bastante",
    "sheets.payShort": "falta",
    "topup.note": "Pagamento no Telegram — as estrelas chegam na hora.",
    "offer.note": "Desconto em uma compra de vídeos comuns. Vale enquanto o cronômetro correr.",
    "offer.left": "Válido por mais {time}",
    "feed.player": "Jogador",
    "feed.videos": "{who}: {n, plural, one {# vídeo} other {# vídeos}}",
    "feed.tries": "{who}: {n, plural, one {# giro} other {# giros}}",
    "feed.discount": "{who}: {n}% de desconto",
    "feed.stars": "{who}: +{n} ★ na sala secreta",
    "feed.keys": "{who}: {n, plural, one {# chave} other {# chaves}}",
  },
  tr: {
    "home.offerTitle": "İNDİRİM −%{pct}",
    "home.forPrice": "{price} ★",
    "home.soon": "Bu oyun yakında açılacak",
    "win.videosWait": "Artık sandığında",
    "win.triesTotal": "Şimdi çevirme: {n}",
    "win.starsTotal": "Hesabında: {n}",
    "win.burnsIn": "Kalan süre:",
    "chest.tapToOpen": "Sandığa dokun",
    "room.sellForKey": "Sandıktan bir video sat — her biri sana bir anahtar verir.",
    "sheets.keyRest": "sandıktan — her biri sana bir",
    "lure.line": "Kapının ardında yıldız kazanabileceğin bir çark var.",
    "lure.step3": "Yıldız kazan",
    "almost.noStars": "YILDIZ YETMİYOR",
    "almost.left": "Henüz yetmiyor",
    "sheets.almostLeft": "— henüz yetmiyor",
    "sheets.payShort": "eksik",
    "topup.note": "Ödeme Telegram'da — yıldızlar hemen gelir.",
    "offer.note": "Normal videoların tek bir alımında indirim. Zamanlayıcı sürdükçe geçerli.",
    "offer.left": "Kalan süre: {time}",
    "editor.enter": "Bir sayı gir",
    "feed.player": "Oyuncu",
    "feed.videos": "{who}: {n, plural, other {# video}}",
    "feed.tries": "{who}: {n, plural, other {# çevirme}}",
    "feed.discount": "{who}: %{n} indirim",
    "feed.stars": "{who}: gizli odada +{n} ★",
    "feed.keys": "{who}: {n, plural, other {# anahtar}}",
  },
  uk: {
    "home.stars": "Зірки на рахунку",
    "home.offerTitle": "ЗНИЖКА −{pct}%",
    "home.soon": "Ця гра скоро відкриється",
    "win.videosWait": "Відео вже у скрині",
    "win.triesTotal": "Тепер спроб: {n}",
    "win.starsTotal": "На рахунку: {n}",
    "win.triesThere": "Спроби вже на рахунку",
    "win.starsThere": "Зірки вже на рахунку",
    "win.burnsIn": "Діє ще",
    "chest.tapToOpen": "Натисни на скриню",
    "room.sellForKey": "Продай відео зі скрині — за кожне отримаєш ключ.",
    "sheets.keyRest": "зі скрині — за кожне отримаєш",
    "lure.line": "За дверима — колесо, де розігрують зірки.",
    "lure.step3": "Виграй зірки",
    "almost.noStars": "НЕ ВИСТАЧАЄ ЗІРОК",
    "almost.left": "Ще не вистачає",
    "sheets.almostLeft": "— ще не вистачає",
    "sheets.payShort": "бракує",
    "sheets.starsBtn": "ПЛАТИТИ {stars} ★",
    "shop.payCrypto": "Криптою — ${usd}",
    "sheets.cryptoCap": "КРИПТОЮ — ${usd}",
    "topup.note": "Оплата в Telegram — зірки прийдуть одразу.",
    "offer.note": "Знижка на одну покупку звичайних відео. Діє, поки йде таймер.",
    "offer.left": "Діє ще {time}",
    "net.check": "Перевір інтернет і спробуй ще раз",
    "net.error": "Немає зв'язку. Спробуй ще раз",
    "down.emptyText": "Призи закінчилися. Загляни пізніше.",
    "down.auth": "Відкрий гру з бота",
    "pay.get": "Ти отримаєш",
    "editor.enter": "Введи число",
    "feed.player": "Гравець",
    "feed.videos": "{who}: {n, plural, one {# відео} few {# відео} many {# відео} other {# відео}}",
    "feed.tries": "{who}: {n, plural, one {# спроба} few {# спроби} many {# спроб} other {# спроби}}",
    "feed.discount": "{who}: знижка~{n}%",
    "feed.stars": "{who}: +{n} ★ у таємній кімнаті",
    "feed.keys": "{who}: {n, plural, one {# ключ} few {# ключі} many {# ключів} other {# ключа}}",
  },
  ar: {
    "home.offerTitle": "خصم −{pct}%",
    "home.soon": "ستُفتح هذه اللعبة قريبًا",
    "win.videosWait": "في صندوقك الآن",
    "win.triesTotal": "المحاولات الآن: {n}",
    "win.starsTotal": "في حسابك: {n}",
    "win.burnsIn": "ساري لمدة",
    "chest.tapToOpen": "المس الصندوق",
    "room.sellForKey": "بِع فيديو من الصندوق — كل فيديو يمنحك مفتاحًا.",
    "sheets.keyRest": "من الصندوق — مقابل كل واحد تحصل على",
    "lure.line": "خلف الباب عجلة تُوزَّع فيها النجوم.",
    "lure.step3": "اربح نجومًا",
    "almost.noStars": "النجوم غير كافية",
    "almost.left": "لا يكفي بعد",
    "sheets.almostLeft": "— لا يكفي بعد",
    "sheets.payShort": "ينقص",
    "topup.note": "الدفع داخل تيليجرام — تصل النجوم فورًا.",
    "offer.note": "خصم على عملية شراء واحدة لفيديوهات عادية. ساري ما دام المؤقت يعمل.",
    "offer.left": "ساري لمدة {time}",
    "feed.player": "لاعب",
    "feed.videos": "{who}: {n, plural, zero {# فيديو} one {فيديو واحد} two {فيديوهان} few {# فيديوهات} many {# فيديو} other {# فيديو}}",
    "feed.tries": "{who}: {n, plural, zero {# محاولة} one {محاولة واحدة} two {محاولتان} few {# محاولات} many {# محاولة} other {# محاولة}}",
    "feed.discount": "{who}: خصم {n}%",
    "feed.stars": "{who}: +{n} ★ في الغرفة السرية",
    "feed.keys": "{who}: {n, plural, zero {# مفتاح} one {مفتاح واحد} two {مفتاحان} few {# مفاتيح} many {# مفتاحًا} other {# مفتاح}}",
  },
};
// win.open stays as it was: tests/e2e (deck, nav, portal, chest-memory, same-look) wait for the exact word «ОТКРЫТЬ»/«ÖFFNEN»/«افتح»
const WIN_OPEN = {ru: "ОТКРЫТЬ", en: "OPEN", de: "ÖFFNEN", es: "ABRIR", fr: "OUVRIR", it: "APRI", nl: "OPEN", pl: "OTWÓRZ", pt: "ABRIR", tr: "AÇ", uk: "ВІДКРИТИ", ar: "افتح"};
for (const l of LANGS) SET[l]["win.open"] = WIN_OPEN[l];
// offer.cta stays: «КУПИТЬ СО СКИДКОЙ» is squeezed to 0.64 in the button (limit 0.75); the button needs to be wider (see TEXTS.md)
const OFFER_CTA = {ru: "КУПИТЬ ВИДЕО", en: "BUY A VIDEO", de: "VIDEO KAUFEN", es: "COMPRAR UN VÍDEO", fr: "ACHETER UNE VIDÉO", it: "COMPRA UN VIDEO", nl: "KOOP EEN VIDEO", pl: "KUP FILM", pt: "COMPRAR VÍDEO", tr: "VİDEO AL", uk: "КУПИТИ ВІДЕО", ar: "اشترِ فيديو"};
for (const l of LANGS) SET[l]["offer.cta"] = OFFER_CTA[l];
// the other languages also get the real minus in the plate title (ru already has it)
SET.en["home.offerTitle"] = "{pct}% OFF";

/** the tag under the home's ticket: the number in words (the «×» of the heading font reads as «+») */
const TRIES_TAG = {
  ru: "{n, plural, one {# ПОПЫТКА} few {# ПОПЫТКИ} many {# ПОПЫТОК} other {# ПОПЫТКИ}}",
  en: "{n, plural, one {# SPIN} other {# SPINS}}",
  de: "{n, plural, one {# DREHUNG} other {# DREHUNGEN}}",
  es: "{n, plural, one {# GIRO} other {# GIROS}}",
  fr: "{n, plural, one {# TOUR} other {# TOURS}}",
  it: "{n, plural, one {# GIRO} other {# GIRI}}",
  nl: "{n, plural, one {# SPIN} other {# SPINS}}",
  pl: "{n, plural, one {# PRÓBA} few {# PRÓBY} many {# PRÓB} other {# PRÓBY}}",
  pt: "{n, plural, one {# GIRO} other {# GIROS}}",
  tr: "{n, plural, other {# ÇEVİRME}}",
  uk: "{n, plural, one {# СПРОБА} few {# СПРОБИ} many {# СПРОБ} other {# СПРОБИ}}",
  ar: "{n, plural, zero {# محاولة} one {محاولة} two {محاولتان} few {# محاولات} many {# محاولة} other {# محاولة}}",
};
// «×{n}» stays for the shop's packs (shop.ts reads home.triesBadge); the home's tag gets its own key with the words
for (const l of LANGS) { SET[l]["home.triesBadge"] = "×{n}"; SET[l]["home.triesTag"] = TRIES_TAG[l]; }

// ---------------------------------------------------------------------------- files
const LINE = /^(\s*)"([^"]+)":\s*("(?:[^"\\]|\\.)*"),\s*$/;
const load = (l) => fs.readFileSync(DIR + l + ".ts", "utf8").split("\n");
const val = (lines, key) => {
  for (const ln of lines) {
    const m = LINE.exec(ln);
    if (m && m[2] === key) return JSON.parse(m[3]);
  }
  return undefined;
};
const enc = (s) => JSON.stringify(s).replaceAll(NB, "\\u00A0");

// ---------------------------------------------------------------------------- non-breaking spaces
const strip = (s) => { let p; do { p = s; s = s.replace(/\{[^{}]*\}/g, ""); } while (s !== p); return s; };
const EXCL = (k) => k.startsWith("editor.") || k === "app.title" || k === "lab.title" || k === "home.offerSub";
// glued or split by the code around a marker: no «last short word» rule
const NO_LAST = new Set(["sheets.keyHot1", "sheets.keyRest", "sheets.keyHot2", "sheets.youHave", "home.savedOnly", "home.left", "home.saved", "home.toDraw"]);
const PREP = { ru: "в|во|и|а|к|ко|с|со|у|о|об|за|на|до|по|не|из|от|но|ни", uk: "в|у|і|й|а|з|із|зі|до|на|по|не|від|та|к|о" };

function fix(lang, key, v) {
  if (EXCL(key)) return v;
  v = v.replace(/([\d}])[ ]★/g, "$1" + NB + "★");
  v = v.replace(/(?<=\S) —/g, NB + "—");
  v = v.replace(/ №/g, NB + "№");
  v = v.replace(/#[ ](?=[^\s{}])/g, "#" + NB);
  if (lang === "fr") v = v.replace(/ ([:!?;%»])/g, NB + "$1").replace(/« /g, "«" + NB);
  if ((lang === "ru" || lang === "uk") && /\p{Ll}/u.test(strip(v))) {
    v = v.replace(new RegExp(`(?<![\\p{L}\\p{N}{#])(${PREP[lang]})[ ](?=\\S)`, "giu"), "$1" + NB);
    if (!NO_LAST.has(key) && (v.match(/[  ]/g) ?? []).length >= 2) v = v.replace(/ ([\p{L}\p{N}]{1,6}[.!?…:)]*)$/u, NB + "$1");
  }
  return v;
}

for (const lang of LANGS) {
  let lines = load(lang);
  const set = Object.fromEntries(Object.entries(SET[lang]).map(([k, v]) => [k, nb(v)]));
  // derived: the room sheet's button repeats the deck's «to the wheel»; the stars button repeats shop.payStars
  set["room.ok"] = val(lines, "deck.toWheel");
  set["sheets.starsBtn"] ??= val(lines, "shop.payStars");
  if (!set["sheets.cryptoCap"]) set["sheets.cryptoCap"] = (set["shop.payCrypto"] ?? val(lines, "shop.payCrypto")).split(/(\{[^{}]*\})/).map((p) => (p.startsWith("{") ? p : p.toLocaleUpperCase(lang))).join("");
  // units: the number of stars always carries its star
  for (const k of ["home.saved", "home.savedOnly", "home.left", "home.toDraw"]) {
    const cur = set[k] ?? val(lines, k);
    const tail = k === "home.saved" ? "{b}" : "{n}";
    if (!cur.includes(tail + NB + "★") && !cur.includes(tail + " ★")) set[k] = cur.replace(tail, tail + " ★");
  }
  const seen = new Set();
  lines = lines.map((ln) => {
    const m = LINE.exec(ln);
    if (!m) return ln;
    const key = m[2];
    seen.add(key);
    let v = key in set ? set[key] : JSON.parse(m[3]);
    v = fix(lang, key, v);
    return `${m[1]}"${key}": ${enc(v)},`;
  });
  // new keys: feed.* after home.winnerLine, home.triesTag after home.triesBadge
  for (const [prefix, anchor] of [["feed.", "home.winnerLine"], ["home.triesTag", "home.triesBadge"]]) {
    const add = Object.keys(set).filter((k) => k.startsWith(prefix) && !seen.has(k));
    if (!add.length) continue;
    const at = lines.findIndex((ln) => LINE.exec(ln)?.[2] === anchor);
    lines.splice(at + 1, 0, ...add.map((k) => `  "${k}": ${enc(fix(lang, k, set[k]))},`));
  }
  fs.writeFileSync(DIR + lang + ".ts", lines.join("\n"));
}
console.log("done");
