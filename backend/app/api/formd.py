from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.services.claude import coach_reply
from app.services.intervals import (
    IntervalsConfigError,
    get_activity,
    get_activities,
    get_fitness_curve,
    get_readiness,
    get_records,
)

router = APIRouter()


class ChatRequest(BaseModel):
    message: str
    conversation_history: list[dict] = []


class ChatResponse(BaseModel):
    response: str
    conversation_history: list[dict]


def _handle_error(exc: Exception) -> HTTPException:
    if isinstance(exc, IntervalsConfigError):
        return HTTPException(status_code=503, detail=str(exc))
    return HTTPException(status_code=502, detail=str(exc))


@router.get("/activities")
async def activities(count: int = 20):
    try:
        return await get_activities(count=count)
    except Exception as exc:
        raise _handle_error(exc) from exc


@router.get("/activities/{activity_id}")
async def activity(activity_id: str):
    try:
        return await get_activity(activity_id)
    except Exception as exc:
        raise _handle_error(exc) from exc


@router.get("/fitness-curve")
async def fitness_curve():
    try:
        return await get_fitness_curve()
    except Exception as exc:
        raise _handle_error(exc) from exc


@router.get("/records")
async def records():
    try:
        return await get_records()
    except Exception as exc:
        raise _handle_error(exc) from exc


@router.get("/readiness")
async def readiness():
    try:
        return await get_readiness()
    except Exception as exc:
        raise _handle_error(exc) from exc


@router.post("/chat", response_model=ChatResponse)
async def chat(req: ChatRequest):
    try:
        text, history = await coach_reply(req.message, req.conversation_history)
    except Exception as exc:
        raise _handle_error(exc) from exc
    return ChatResponse(response=text, conversation_history=history)


@router.get("/chat/starters")
async def chat_starters() -> list[str]:
    return [
        "Am I ready for a hard session today?",
        "Is my fatigue too high this week?",
        "How is my fitness trending?",
        "What should I do next?",
    ]
