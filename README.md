# AI Chatbot Using LLM

A modern, multi-provider AI chatbot web application that supports multiple Large Language Models through a unified interface.

## 🎯 Features

- **Multiple LLM Providers**: Switch between local, OpenAI, Grok (xAI), and Gemini models
- **Flexible Architecture**: Modular design for easy provider customization
- **Web Interface**: Clean, responsive HTML/CSS/JS frontend
- **Real-time Chat**: FastAPI backend with WebSocket-ready architecture
- **No Database Required**: Chat history stored client-side (browser memory)
- **Easy Configuration**: Environment-based provider selection

## Prerequisites

- **Python 3.8+**
- **pip** (Python package manager)
- **Virtual environment** (recommended)
- **API Key** (if using cloud providers: OpenAI, Grok, or Gemini)
- **4GB+ RAM** (for local models)
- **Internet connection** (for downloading models on first run)

## Project Structure

```
AI-Chatbot/
├── app/
│   ├── __init__.py
│   ├── config.py           # Configuration management
│   ├── llm_service.py      # LLM provider logic
│   ├── main.py             # FastAPI entry point
│   └── schemas.py          # Pydantic models
├── static/
│   ├── app.js              # Frontend JavaScript
│   └── style.css           # Styling
├── templates/
│   └── index.html          # Main UI
├── .env.example            # Environment template
├── .gitignore
├── requirements.txt
└── README.md
```

## Installation & Setup

### Step 1: Create and activate virtual environment

#### Windows (PowerShell)
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

#### Windows (Command Prompt)
```cmd
python -m venv .venv
.venv\Scripts\activate.bat
```

#### macOS/Linux
```bash
python -m venv .venv
source .venv/bin/activate
```

### Step 2: Install dependencies

```bash
pip install -r requirements.txt
```

### Step 3: Configure environment variables

Copy `.env.example` to `.env` in the project root:

```bash
cp .env.example .env
```

Then configure your chosen LLM provider below.

## LLM Provider Configuration

### Option A: Local LLM (Default - No API Key Required)

Best for: Privacy-focused users, offline use, development testing

```env
LLM_PROVIDER=local
LOCAL_MODEL_NAME=google/flan-t5-base
LOCAL_MAX_NEW_TOKENS=200
```

**Notes:**
- First run downloads the model (~2-3GB) - this may take several minutes
- Requires sufficient RAM and disk space
- No internet required after model download

### Option B: OpenAI

Requires: Active OpenAI API account with credits

```env
LLM_PROVIDER=openai
OPENAI_API_KEY=your_openai_api_key_here
OPENAI_MODEL=gpt-4o-mini
```

**Available Models:**
- `gpt-4o` (Most capable)
- `gpt-4o-mini` (Faster, cost-effective)
- `gpt-3.5-turbo` (Legacy)


**Notes:**
- Provides fast, uncensored responses
- Visit https://console.x.ai/ to get API key

### Option C: Gemini (Google)

Requires: Active Google AI Studio account with credits

```env
LLM_PROVIDER=gemini
GEMINI_API_KEY=your_google_ai_api_key_here
GEMINI_MODEL=gemini-2.0-flash
GEMINI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
```

**Available Models:**
- `gemini-2.0-flash` (Latest, fastest)
- `gemini-1.5-pro` (Most capable)

## Running the Application

### Start the development server

```bash
uvicorn app.main:app --reload
```

### Access the application

Open your browser and navigate to:
```
http://127.0.0.1:8000
```

**Server Details:**
- Host: `127.0.0.1` (localhost)
- Port: `8000`
- Auto-reload: Enabled (for development)

For production, use:
```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## Usage

1. Open the chatbot interface in your browser
2. Type your message in the input box
3. Press Enter or click Send
4. The chatbot responds with the configured LLM
5. Chat history is maintained in your browser session

## Troubleshooting

| Issue | Solution |
|-------|----------|
| **Model download stuck** | Ensure you have 4GB+ free disk space and stable internet. Restart the app. |
| **"API key invalid" error** | Verify your API key in `.env` file. Check that it has active credits. |
| **Port 8000 already in use** | Change port: `uvicorn app.main:app --port 8001` |
| **Out of memory error** | Close other applications. Use a smaller model or cloud provider. |
| **Slow responses** | Local models are slower than cloud providers. Consider switching to OpenAI/Gemini. |
| **Module not found error** | Run `pip install -r requirements.txt` again. Ensure virtual environment is activated. |

## Important Notes

- **Chat History**: Stored only in browser memory; clears on page refresh
- **API Costs**: Cloud providers charge per API call. Monitor your usage.
- **Privacy**: Local model keeps all data on your machine. Cloud providers may log requests.
- **Model Size**: Local models (~2-3GB) require more disk space than cloud alternatives
- **Performance**: Local models are CPU/GPU dependent; cloud providers offer consistent speed

## Environment Variables Reference

| Variable | Default | Description |
|----------|---------|-------------|
| `LLM_PROVIDER` | `local` | Which provider to use: `local`, `openai`, `grok`, `gemini` |
| `LOCAL_MODEL_NAME` | `google/flan-t5-base` | Hugging Face model identifier for local provider |
| `LOCAL_MAX_NEW_TOKENS` | `200` | Max tokens generated by local model |
| `OPENAI_API_KEY` | - | Your OpenAI API key |
| `OPENAI_MODEL` | `gpt-4o-mini` | OpenAI model name |
| `GEMINI_API_KEY` | - | Your Google AI API key |
| `GEMINI_MODEL` | `gemini-2.0-flash` | Google Gemini model name |
