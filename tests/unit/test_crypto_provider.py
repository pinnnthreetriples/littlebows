"""The provider registry and the CryptoBot adapter behind `services/checkout.provider`."""

import json
from datetime import timedelta

import respx

from shop_bot.config import Settings
from shop_bot.payments.cryptobot.provider import CryptoBotProvider
from shop_bot.services.checkout import provider
from tests.handlers.cryptobot_fake import CB_API, CB_TOKEN, FakeCryptoBot
from tests.handlers.harness import TEST_TOKEN


def test_the_registry_builds_cryptobot_only_when_it_is_set_up() -> None:
    assert provider(Settings(bot_token=TEST_TOKEN), "cryptobot") is None
    config = Settings(bot_token=TEST_TOKEN, cryptobot_token=CB_TOKEN, cryptobot_api_base=CB_API)
    assert isinstance(provider(config, "cryptobot"), CryptoBotProvider)
    assert provider(config, "stars") is None and provider(config, "paypal") is None


@respx.mock
async def test_the_cryptobot_adapter_keeps_its_wire_format() -> None:
    fake = FakeCryptoBot()
    config = Settings(bot_token=TEST_TOKEN, cryptobot_token=CB_TOKEN, cryptobot_api_base=CB_API)
    adapter = provider(config, "cryptobot")
    assert isinstance(adapter, CryptoBotProvider) and adapter.can_cancel
    opened = await adapter.create_invoice("inv-5", 250, "Videos", timedelta(minutes=60))
    assert (opened.external_id, opened.pay_url) == ("cb:1", "https://t.me/CryptoBot?start=IV1")
    sent = json.loads(fake.create.calls.last.request.content)
    assert (sent["amount"], sent["payload"], sent["expires_in"]) == ("2.50", "inv-5", 3600)
    assert await adapter.get_status("cb:1") == "pending"
    fake.statuses["1"] = "paid"
    assert await adapter.get_status("cb:1") == "paid"
    fake.statuses["1"] = "expired"
    assert await adapter.get_status("cb:1") == "expired"
    fake.statuses["1"] = "active"
    await adapter.cancel("cb:1")
    assert await adapter.get_status("cb:1") == "unknown"
