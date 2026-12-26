"""The no-extra-spend guard.

Each vendor's command-line tool uses your plan when you are signed in, but quietly
switches to pay-per-use billing if it finds an API key. So before any message goes
out, the keys are removed from what that tool can see.
"""
from __future__ import annotations

import os

PAID_KEYS = {
    "claude": ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL",
               "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY"),
    "grok": ("XAI_API_KEY", "GROK_API_KEY"),
    "muse": ("META_API_KEY", "MODEL_API_KEY"),
}


class SpendBlocked(Exception):
    """Raised when a message might be billed outside your plan."""


def clean_env(adapter: str) -> dict[str, str]:
    drop = set(PAID_KEYS.get(adapter, ()))
    return {k: v for k, v in os.environ.items() if k not in drop}


def paid_keys_present(adapter: str) -> list[str]:
    return [k for k in PAID_KEYS.get(adapter, ()) if os.environ.get(k)]
