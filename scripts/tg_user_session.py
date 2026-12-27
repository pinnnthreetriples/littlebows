"""One-time helper to create a Telethon StringSession for deleting posts from the main channel.

Run interactively on your machine or on the VPS:
    uv run python scripts/tg_user_session.py

Recommended setup:
1. Use a separate technical Telegram account (not your main personal account).
2. Add it to the main video channel as an administrator with ONLY «Удаление сообщений».
3. Put the printed TG_USER_SESSION=... line into .env (alongside TG_API_ID and TG_API_HASH) and
   restart the `littlebows` service.
"""

import asyncio
import os
import sys

from dotenv import load_dotenv
from telethon import TelegramClient
from telethon.sessions import StringSession


async def main() -> None:
    load_dotenv()
    raw_id = os.environ.get("TG_API_ID", "").strip() or input("TG_API_ID: ").strip()
    api_hash = os.environ.get("TG_API_HASH", "").strip() or input("TG_API_HASH: ").strip()
    if not (raw_id.isascii() and raw_id.isdigit()) or not api_hash:
        print("TG_API_ID (number) and TG_API_HASH are required.", file=sys.stderr)
        raise SystemExit(1)
    api_id = int(raw_id)
    async with TelegramClient(StringSession(), api_id, api_hash, receive_updates=False) as client:
        session = client.session.save()
    if not session:
        print("Failed to obtain a Telegram session string.", file=sys.stderr)
        raise SystemExit(1)
    print("\nAdd this line to .env (keep it secret, never commit it):\n")
    print(f"TG_USER_SESSION={session}")


if __name__ == "__main__":
    asyncio.run(main())
