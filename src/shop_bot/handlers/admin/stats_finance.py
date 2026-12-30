"""Owner's cash and risk view under «Выручка»."""

from shop_bot.services.games.finance_summary import STRESS, Summary


def _percent(value: float | None) -> str:
    return "—" if value is None else f"{value:.1%}"


def finance_text(report: Summary, period: str) -> str:
    income, margin = report.revenue, report.margin
    reels, s = report.reels, report.strategy
    jackpot = "открыт" if reels.jackpot_open else "копится"
    left = "—" if s.mean_remainder is None else f"{s.mean_remainder:.1f} ★"
    return "\n".join(
        [
            "💼 Касса и риски за всё время",
            f"Игры ${margin.gross_usd:.2f}",
            f"Stars {income.stars_in} ★  CryptoBot ${income.crypto_cents / 100:.2f} ({income.crypto_in} ★)",
            f"Магазин отдельно  Stars {income.video_stars_in} ★  CryptoBot ${income.video_crypto_cents / 100:.2f} ({income.video_crypto_in} ★)",
            "",
            f"Отправлено {report.sent} ★  Ждут {report.pending} ★",
            f"К выводу сейчас с заявками {report.l_now} ★",
            f"Потолок будущих выплат {report.l_max} ★",
            f"Маржа игр {_percent(margin.actual)}  При стрессе {_percent(margin.stress)}",
            "",
            f"Все Stars за 21 день {income.recent_stars_21d} ★",
            f"Возвраты за всё время {report.refunded_stars} ★",
            f"Ранние выплаты до возврата ≈ {report.early_losses} ★",
            f"Риск ({STRESS:.0%} за 21 день и ранние выплаты) ${margin.risk_usd:.2f}",
            "",
            f"🎰 Фонд {reels.raw} ★  Доступно {reels.fund} ★  Джекпот {jackpot}",
            f"RTP бесплатно {_percent(reels.free_rtp)} / 25%",
            f"RTP в пакете 100 {_percent(reels.paid_rtp)} / 85%",
            "",
            f"📅 {period}  Заявок {s.requests}  Игроков {s.players}",
            f"Частично {_percent(s.partial)}  Полностью {_percent(s.full)} (из {s.known_balances})",
            f"До конца пакета {_percent(s.immediate)}  После {_percent(s.end_of_pack)} (из {s.known_tries})",
            f"В среднем от депозита {_percent(s.mean_fraction)}",
            f"Остаток при частичном выводе в среднем {left}",
            f"Снова купили попытки после первой заявки {_percent(s.repeat)}",
        ]
    )
