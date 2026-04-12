from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.llm_service import LLMService
from app.schemas import ChatRequest, ChatResponse

load_dotenv()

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
else:
    startup_error = ""


@app.get("/", response_class=HTMLResponse)
def read_index() -> str:
    index_path = BASE_DIR / "templates" / "index.html"
    return index_path.read_text(encoding="utf-8")


@app.post("/api/chat", response_model=ChatResponse)
def chat(payload: ChatRequest) -> ChatResponse:
    if llm_service is None:
        raise HTTPException(
            status_code=500,
            detail=f"LLM initialization failed: {startup_error}",
        )

    try:
        reply = llm_service.chat(payload.message, payload.history)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    return ChatResponse(
        reply=reply,
        provider=llm_service.provider,
        model=llm_service.model_name,
    )
