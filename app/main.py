import json
import logging
from collections.abc import Iterator
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from app.attachments import MAX_FILE_BYTES, AttachmentError, build_turns, extract_text
from app.config import settings
from app.llm_service import LLMService, friendly_error
from app.schemas import AttachmentResult, ChatRequest, ChatResponse

logger = logging.getLogger(__name__)

app = FastAPI(title=settings.APP_NAME, version=settings.APP_VERSION)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = Path(__file__).resolve().parent.parent
app.mount("/static", StaticFiles(directory=BASE_DIR / "static"), name="static")

try:
    llm_service = LLMService()
except Exception as exc:
    llm_service = None
    startup_error = str(exc)
    logger.exception("LLM initialization failed")
else:
    startup_error = ""


@app.get("/", response_class=HTMLResponse)
def read_index() -> str:
    index_path = BASE_DIR / "templates" / "index.html"
    return index_path.read_text(encoding="utf-8")


@app.get("/api/info")
def info() -> dict[str, object]:
    return {
        "provider": llm_service.provider if llm_service else settings.LLM_PROVIDER,
        "model": llm_service.model_name if llm_service else "",
        "ready": llm_service is not None,
        "attachment_chars": settings.MAX_ATTACHMENT_CHARS,
    }


@app.post("/api/attachments", response_model=AttachmentResult)
async def read_attachment(name: str, request: Request) -> AttachmentResult:
    """Read the text of one file, sent as the raw request body. Nothing is stored."""
    data = bytearray()
    async for part in request.stream():
        data += part
        if len(data) > MAX_FILE_BYTES:
            raise HTTPException(status_code=413, detail="This file is larger than 10 MB.")
    try:
        text, truncated = await run_in_threadpool(
            extract_text, bytes(data), settings.MAX_ATTACHMENT_CHARS
        )
    except AttachmentError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return AttachmentResult(name=name[:255] or "file", text=text, truncated=truncated)


def prepare(payload: ChatRequest) -> tuple[str, list[dict[str, str]]]:
    return build_turns(
        payload.message, payload.files, payload.history, settings.MAX_ATTACHMENT_CHARS
    )


@app.post("/api/chat", response_model=ChatResponse)
def chat(payload: ChatRequest) -> ChatResponse:
    if llm_service is None:
        raise HTTPException(
            status_code=500,
            detail=f"LLM initialization failed: {startup_error}",
        )

    try:
        reply = llm_service.chat(*prepare(payload))
    except Exception as exc:
        logger.exception("Chat request failed")
        raise HTTPException(status_code=500, detail=friendly_error(exc)) from exc

    return ChatResponse(
        reply=reply,
        provider=llm_service.provider,
        model=llm_service.model_name,
    )


@app.post("/api/chat/stream")
def chat_stream(payload: ChatRequest) -> StreamingResponse:
    """Stream the reply as one JSON event per line: delta, then done or error."""

    def events() -> Iterator[str]:
        try:
            if llm_service is None:
                message = f"The model isn't set up yet: {startup_error}"
                yield json.dumps({"type": "error", "message": message}) + "\n"
                return
            for event in llm_service.stream(*prepare(payload)):
                yield json.dumps(event) + "\n"
        except Exception as exc:
            logger.exception("Chat stream failed")
            yield json.dumps({"type": "error", "message": friendly_error(exc)}) + "\n"

    return StreamingResponse(
        events(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
