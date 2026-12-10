"""The web version of the bot: a Telegram-like chat page that drives the bot's own handlers.

The page sends what the user typed or pressed (routes.py); it becomes an ordinary Telegram
update (updates.py) that the bot's dispatcher handles with a bot of its own (bot.py). Whatever
that bot sends to the user is kept as a message of the web chat (bodies.py, store.py) and shown
on the page; anything else (a protected video, a message to an admin) goes to Telegram as usual."""
