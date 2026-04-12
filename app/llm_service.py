from __future__ import annotations

from typing import Any

from app.config import settings


class LLMService:
    def __init__(self) -> None:
        self.provider = settings.LLM_PROVIDER
        self.model_name = ""
        self._local_pipeline: Any | None = None
        self._openai_client: Any | None = None

        if self.provider == "local":
            self._init_local()
        elif self.provider in {"openai", "grok", "gemini"}:
            self._init_openai_compatible()
        else:
            raise ValueError(
                "Unsupported LLM_PROVIDER. Use one of: local, openai, grok, gemini."
            )

    def _init_local(self) -> None:
        from transformers import pipeline

        self.model_name = settings.LOCAL_MODEL_NAME
        self._local_pipeline = pipeline(
            task="text2text-generation",
            model=self.model_name,
        )

    def _init_openai_compatible(self) -> None:
        from openai import OpenAI

        if self.provider == "openai":
            if not settings.OPENAI_API_KEY:
                raise ValueError(
                    "OPENAI_API_KEY is required when LLM_PROVIDER=openai. "
                    "Set it in your .env file."
                )

            self.model_name = settings.OPENAI_MODEL
            self._openai_client = OpenAI(api_key=settings.OPENAI_API_KEY)
            return

        if self.provider == "gemini":
            if not settings.GEMINI_API_KEY:
                raise ValueError(
                    "GEMINI_API_KEY is required when LLM_PROVIDER=gemini. "
                    "Set it in your .env file."
                )

            self.model_name = settings.GEMINI_MODEL
            self._openai_client = OpenAI(
                api_key=settings.GEMINI_API_KEY,
                base_url=settings.GEMINI_BASE_URL,
            )
            return

        if not settings.GROK_API_KEY:
            raise ValueError(
                "GROK_API_KEY is required when LLM_PROVIDER=grok. "
                "Set it in your .env file."
            )

        self.model_name = settings.GROK_MODEL
        self._openai_client = OpenAI(
            api_key=settings.GROK_API_KEY,
            base_url=settings.GROK_BASE_URL,
        )

    def chat(self, message: str, history: list[dict[str, str]]) -> str:
        if self.provider in {"openai", "grok", "gemini"}:
            return self._chat_openai(message, history)
        return self._chat_local(message, history)

    def _chat_local(self, message: str, history: list[dict[str, str]]) -> str:
        if self._local_pipeline is None:
            raise RuntimeError("Local model pipeline is not initialized")

        conversation = self._build_prompt(message, history)
        output = self._local_pipeline(
            conversation,
            max_new_tokens=settings.LOCAL_MAX_NEW_TOKENS,
            do_sample=True,
            temperature=0.7,
            top_p=0.9,
        )

        if not output:
            return "I could not generate a response."

        text = output[0].get("generated_text", "").strip()
        return text or "I could not generate a response."

    def _chat_openai(self, message: str, history: list[dict[str, str]]) -> str:
        if self._openai_client is None:
            raise RuntimeError("OpenAI client is not initialized")

        messages: list[dict[str, str]] = [
            {
                "role": "system",
                "content": (
                    "You are a helpful, concise AI assistant. "
                    "Answer clearly and safely."
                ),
            }
        ]

        for item in history[-10:]:
            role = item.get("role", "")
            content = item.get("content", "")
            if role in {"user", "assistant"} and content:
                messages.append({"role": role, "content": content})

        messages.append({"role": "user", "content": message})

        response = self._openai_client.chat.completions.create(
            model=self.model_name,
            messages=messages,
            temperature=0.7,
            max_tokens=300,
        )

        return response.choices[0].message.content or "I could not generate a response."

    @staticmethod
    def _build_prompt(message: str, history: list[dict[str, str]]) -> str:
        # Keep recent turns to improve relevance while staying lightweight.
        turns = []
        for item in history[-8:]:
            role = item.get("role", "")
            content = item.get("content", "")
            if role == "user" and content:
                turns.append(f"User: {content}")
            elif role == "assistant" and content:
                turns.append(f"Assistant: {content}")

        turns.append(f"User: {message}")
        turns.append("Assistant:")
        return "\n".join(turns)
