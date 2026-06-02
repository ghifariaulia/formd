from __future__ import annotations

import json
from typing import Any

from anthropic import AsyncAnthropic

from app.core.config import settings
from app.services.intervals import get_fitness_curve, get_readiness, get_recent_activities


SYSTEM_PROMPT = """You are Formd, an AI endurance training coach.

Use the supplied intervals.icu context only. Be specific, cite dates and numbers, and keep advice concise.
Call out fatigue and readiness risks directly. End with one or two practical next steps.
"""


async def coach_reply(message: str, history: list[dict[str, Any]]) -> tuple[str, list[dict[str, Any]]]:
    if not settings.claude_api_key:
        raise RuntimeError("CLAUDE_API_KEY must be set")

    context = {
        "recent_activities": await get_recent_activities(days=14),
        "fitness_curve": await get_fitness_curve(),
        "readiness": await get_readiness(),
    }
    messages = [
        *history[-12:],
        {
            "role": "user",
            "content": (
                "Training context JSON:\n"
                f"{json.dumps(context, separators=(',', ':'))}\n\n"
                f"Question: {message}"
            ),
        },
    ]
    client = AsyncAnthropic(api_key=settings.claude_api_key)
    response = await client.messages.create(
        model=settings.claude_model,
        max_tokens=900,
        system=SYSTEM_PROMPT,
        messages=messages,
    )
    text = "".join(block.text for block in response.content if block.type == "text")
    updated = [*history[-12:], {"role": "user", "content": message}, {"role": "assistant", "content": text}]
    return text, updated
