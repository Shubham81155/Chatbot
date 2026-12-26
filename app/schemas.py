from pydantic import BaseModel, Field


class Attachment(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    text: str


class AttachmentResult(Attachment):
    truncated: bool


class HistoryItem(BaseModel):
    role: str = ""
    content: str = ""
    files: list[Attachment] = Field(default_factory=list)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    files: list[Attachment] = Field(default_factory=list, max_length=5)
    history: list[HistoryItem] = Field(default_factory=list)


class ChatResponse(BaseModel):
    reply: str
    provider: str
    model: str
