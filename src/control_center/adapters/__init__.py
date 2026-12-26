"""One small file per vendor. Nothing outside this folder knows how a vendor works.

To support a new bot, add a file with a class that extends Adapter and list it here.
"""
from __future__ import annotations

from ..config import Bot
from .base import Adapter, Check, Reply, SendError
from .claude import ClaudeAdapter
from .grok import GrokAdapter
from .muse import MuseAdapter

ADAPTERS: dict[str, type[Adapter]] = {
    "link": Adapter,
    "claude": ClaudeAdapter,
    "grok": GrokAdapter,
    "muse": MuseAdapter,
}


def for_bot(bot: Bot) -> Adapter:
    try:
        return ADAPTERS[bot.adapter](bot)
    except KeyError:
        raise SendError(f'{bot.name} uses the adapter "{bot.adapter}", which does not exist. '
                        f'Choose one of: {", ".join(ADAPTERS)}.') from None


__all__ = ["ADAPTERS", "Adapter", "Check", "Reply", "SendError", "for_bot"]
