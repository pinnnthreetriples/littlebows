// The page's own words, in Russian and English. The bot's messages come translated from the bot.

const WORDS = {
  ru: {
    gate_title: "Веб-версия",
    code: "Код",
    enter: "Войти",
    have_code: "У меня есть код",
    no_code: "Войти без кода",
    bot_link: "Открыть бота в Telegram",
    guest: "Гость",
    bot: "бот",
    typing: "печатает…",
    connecting: "соединение…",
    message: "Сообщение",
    start: "Начать",
    empty_sub: "Тот же магазин, что в Telegram: кнопки, покупки и архив.",
    signed_in: "Вы вошли в веб-версию",
    new_code: "Новый код для входа",
    code_note: "Сохраните код: по нему можно войти с любого устройства. Прежний код больше не действует.",
    open_tg: "Открыть в Telegram",
    theme: "Тема",
    theme_auto: "Как в системе",
    theme_light: "Светлая",
    theme_dark: "Тёмная",
    log_out: "Выйти",
    log_out_all: "Выйти на всех устройствах",
    sure_out_all: "Выйти на всех устройствах? Чтобы войти снова, понадобится код или ссылка из бота.",
    bad_code: "Неверный код. Проверьте его или возьмите новый в профиле.",
    short_code: "В коде 12 знаков.",
    slow: "Слишком много попыток. Подождите 10 минут.",
    check: "Не удалось убедиться, что вы не робот. Попробуйте ещё раз.",
    bad_link: "Ссылка устарела или уже открыта. Откройте веб-версию в боте ещё раз или войдите по коду.",
    offline: "Нет связи с сервером. Попробуйте ещё раз.",
    ended: "Сессия завершена. Войдите снова.",
    copied: "Код скопирован",
    today: "Сегодня",
    yesterday: "Вчера",
    profile: "Профиль",
    down: "Вниз",
    keyboard: "Клавиатура бота",
    send: "Отправить",
    copy: "Скопировать",
    menu: "Команды",
    cmd_start: "Начать сначала",
    spoiler: "Нажмите, чтобы показать",
    moved_title: "Аккаунт перенесён в Telegram",
    moved_text: "Откройте сайт по ссылке от бота: он уже прислал её в Telegram.",
    switch_title: "Войти в другой аккаунт?",
    switch_note: "Текущий сеанс будет закрыт.",
    switch_guest: "Вы сейчас гость: аккаунт гостя со всеми покупками и попытками будет потерян.",
    switch_keep: "Остаться в текущем",
    switch_go: "Войти в другой",
    play_title: "Игра в Telegram",
    play_spin: "Твоя игра и бесплатные попытки ждут в Telegram-боте.",
    play_video: "Бесплатное видео и колесо удачи ждут в Telegram-боте.",
    play_withdraw: "Баланс и вывод работают в Telegram-боте.",
    play_hint: "Откроется Telegram → нажми Start → сразу появится кнопка игры",
    close: "Закрыть",
  },
  en: {
    gate_title: "Web version",
    code: "Code",
    have_code: "I have a code",
    no_code: "Continue without a code",
    bot_link: "Open the bot in Telegram",
    guest: "Guest",
    enter: "Sign in",
    get_code: "Get a code in Telegram",
    bot: "bot",
    typing: "typing…",
    connecting: "connecting…",
    message: "Message",
    start: "Start",
    empty_sub: "The same shop as in Telegram: buttons, purchases and archive.",
    signed_in: "You are signed in to the web version",
    new_code: "New sign-in code",
    code_note: "Keep the code: it signs you in on any device. The previous code no longer works.",
    open_tg: "Open in Telegram",
    theme: "Theme",
    theme_auto: "System",
    theme_light: "Light",
    theme_dark: "Dark",
    log_out: "Sign out",
    log_out_all: "Sign out everywhere",
    sure_out_all: "Sign out on every device? To sign in again you will need a code or a link from the bot.",
    bad_code: "Wrong code. Check it or get a new one in your profile.",
    short_code: "The code has 12 characters.",
    slow: "Too many tries. Wait 10 minutes.",
    check: "Could not make sure you are not a robot. Try again.",
    bad_link: "This link has expired or was already used. Open the web version from the bot again or sign in with a code.",
    offline: "No connection to the server. Try again.",
    ended: "Your session has ended. Please sign in again.",
    copied: "Code copied",
    today: "Today",
    yesterday: "Yesterday",
    profile: "Profile",
    down: "Down",
    keyboard: "Bot keyboard",
    send: "Send",
    copy: "Copy",
    menu: "Commands",
    cmd_start: "Start over",
    spoiler: "Tap to reveal",
    moved_title: "Your account has moved to Telegram",
    moved_text: "Open the site with the link from the bot: it has already sent it to you in Telegram.",
    switch_title: "Sign in to another account?",
    switch_note: "The current session will be closed.",
    switch_guest: "You are a guest now: the guest account with all its purchases and tries will be lost.",
    switch_keep: "Stay in this one",
    switch_go: "Sign in to the other",
    play_title: "Play in Telegram",
    play_spin: "Your game and free tries are waiting in the Telegram bot.",
    play_video: "Your free video and fortune wheel are waiting in the Telegram bot.",
    play_withdraw: "Balance and withdrawals work in the Telegram bot.",
    play_hint: "Telegram opens → tap Start → the Play button appears right away",
    close: "Close",
  },
};

let lang = pick(navigator.language);

function pick(code) {
  const base = String(code || navigator.language || "").slice(0, 2).toLowerCase();
  return ["ru", "uk"].includes(base) ? "ru" : "en";
}

export function setLang(code) {
  lang = pick(code);
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll("[data-ph]")) el.placeholder = t(el.dataset.ph);
  for (const el of document.querySelectorAll("[data-label]")) {
    el.setAttribute("aria-label", t(el.dataset.label));
    el.title = t(el.dataset.label);
  }
}

export function locale() {
  return lang;
}

export function t(key) {
  return WORDS[lang][key] ?? WORDS.ru[key] ?? key;
}
