from __future__ import annotations

from shop_bot.services.copier.access import AccessError, Writer, check_source, preflight
from shop_bot.services.copier.clients import POOL, CopierUnavailableError, TelethonPool
from shop_bot.services.copier.config import (
    ALLOWED_ENTITIES,
    SAFE_DOCUMENT_ATTRIBUTES,
    SAFETY_PRESETS,
    CopierConfig,
    FloodSafetyAbortError,
    SafetyPreset,
)
from shop_bot.services.copier.engine import ChannelCopier
from shop_bot.services.copier.filter import DeletionFilter, parse_deletion_rules
from shop_bot.services.copier.job import finish_job, run_task
from shop_bot.services.copier.peer import clean_peer_url, parse_peer
from shop_bot.services.copier.queue import (
    CANCEL_EVENTS,
    QUEUE,
    CopierQueue,
    resume_unfinished,
    start_copier,
    stop_copier,
)
from shop_bot.services.copier.report import send_job_report

__all__ = [
    "ALLOWED_ENTITIES",
    "CANCEL_EVENTS",
    "POOL",
    "QUEUE",
    "AccessError",
    "ChannelCopier",
    "CopierConfig",
    "CopierQueue",
    "CopierUnavailableError",
    "DeletionFilter",
    "FloodSafetyAbortError",
    "SAFE_DOCUMENT_ATTRIBUTES",
    "SAFETY_PRESETS",
    "SafetyPreset",
    "TelethonPool",
    "Writer",
    "check_source",
    "clean_peer_url",
    "finish_job",
    "parse_deletion_rules",
    "parse_peer",
    "preflight",
    "resume_unfinished",
    "run_task",
    "send_job_report",
    "start_copier",
    "stop_copier",
]
