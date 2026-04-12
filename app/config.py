import os


class Settings:
    APP_NAME = "AI Chatbot"
    APP_VERSION = "1.0.0"

    # provider: local | openai | grok | gemini
    LLM_PROVIDER = os.getenv("LLM_PROVIDER", "local").lower()

    # Local model settings
    LOCAL_MODEL_NAME = os.getenv("LOCAL_MODEL_NAME", "google/flan-t5-base")
    LOCAL_MAX_NEW_TOKENS = int(os.getenv("LOCAL_MAX_NEW_TOKENS", "200"))

    # OpenAI settings
    OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
    OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")

    # Grok/xAI settings
    GROK_API_KEY = os.getenv("GROK_API_KEY", "")
    GROK_MODEL = os.getenv("GROK_MODEL", "grok-2-latest")
    GROK_BASE_URL = os.getenv("GROK_BASE_URL", "https://api.x.ai/v1")

    # Gemini (Google AI) settings
    GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
    GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
    GEMINI_BASE_URL = os.getenv(
        "GEMINI_BASE_URL",
        "https://generativelanguage.googleapis.com/v1beta/openai",
    )


settings = Settings()
