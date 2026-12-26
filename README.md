# AI Chatbot

A web chatbot that works with a local model, Ollama, OpenAI, Grok (xAI) or Gemini. It has a FastAPI backend and a plain HTML, CSS and JavaScript frontend with no build step.

![Start screen with a glowing orb, a greeting and starter prompts](docs/screenshots/start-dark.png)

## Features

- **Choice of model**: switch provider in one settings file
- **Live replies**: text appears as it is written, with Stop, Retry and Regenerate
- **Formatted answers**: lists, tables, and code blocks with a copy button
- **Saved chats**: a sidebar to switch between, rename and delete chats
- **File attachments**: ask about text files and PDFs
- **Light and dark themes**, and a layout for phones
- **No database**: chats are stored in your browser

## Screenshots

**Chat with formatted code**

![A chat showing a Python function in a code block, with saved chats in the sidebar](docs/screenshots/chat.png)

**Questions about an attached PDF**

![A PDF attached to a message, and a reply that lists its agenda as a table](docs/screenshots/attachment.png)

**Light theme**

![The start screen in the light theme](docs/screenshots/start-light.png)

**Phone**

<img src="docs/screenshots/phone.png" alt="The start screen on a phone" width="300" />

## Setup

You need **Python 3.10 to 3.13**, plus Ollama or an API key unless you use the built-in local model.

1. Get the code:

   ```bash
   git clone https://github.com/Shubham81155/Chatbot.git
   cd Chatbot
   ```

2. Create and activate a virtual environment:

   ```powershell
   # Windows (PowerShell)
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```

   ```bash
   # macOS or Linux
   python3 -m venv .venv
   source .venv/bin/activate
   ```

3. Install the dependencies:

   ```bash
   pip install -r requirements.txt
   ```

4. Copy the settings file, then [choose a model](#choose-a-model) in `.env`:

   ```bash
   cp .env.example .env
   ```

5. Start the app and open <http://127.0.0.1:8000>:

   ```bash
   uvicorn app.main:app --reload --reload-dir app
   ```

Restart the app after changing `.env`.

## Choose a model

Set these in `.env`. Never commit that file: it holds your API keys.

### Ollama

Runs on your own computer, with no API key. Install [Ollama](https://ollama.com), then run `ollama pull qwen2.5:1.5b`.

```env
LLM_PROVIDER=openai
OPENAI_API_KEY=ollama
OPENAI_MODEL=qwen2.5:1.5b
OPENAI_BASE_URL=http://localhost:11434/v1
```

`LLM_PROVIDER` is `openai` because Ollama accepts the same requests. The key can be any text. If the chatbot runs inside Docker and Ollama doesn't, use `http://host.docker.internal:11434/v1`.

Small models like this one are fast but often wrong. Use a larger one if your computer can run it.

### OpenAI

Get a key from the [OpenAI dashboard](https://platform.openai.com/api-keys).

```env
LLM_PROVIDER=openai
OPENAI_API_KEY=your_key
OPENAI_MODEL=gpt-4o-mini
```

Leave `OPENAI_BASE_URL` out.

### Grok (xAI)

Get a key from the [xAI console](https://console.x.ai/).

```env
LLM_PROVIDER=grok
GROK_API_KEY=your_key
GROK_MODEL=grok-2-latest
```

### Gemini (Google)

Get a key from [Google AI Studio](https://aistudio.google.com/apikey).

```env
LLM_PROVIDER=gemini
GEMINI_API_KEY=your_key
GEMINI_MODEL=gemini-2.0-flash
```

Providers retire models over time. If you see "The configured model wasn't found", pick a current name from your provider's model list.

### Built-in local model

The default. It needs no key or other software, and downloads about 1 GB the first time.

```env
LLM_PROVIDER=local
LOCAL_MODEL_NAME=google/flan-t5-base
```

This is a small, basic model. It shows each reply all at once and can't handle long files, so Ollama is usually the better local choice.

## Using the chatbot

- **Enter** sends. **Shift+Enter** adds a new line.
- Replies keep going if you switch to another chat.
- Deleting a chat can be undone for a few seconds.
- Type your name at the bottom of the sidebar to use it in the greeting.

### Attaching files

Click the paperclip, drag files onto the page, or paste them. You can attach up to 5 files at a time, 10 MB each. Scanned PDFs can't be read because they contain pictures, not text.

Only the first 8,000 characters are used, about 3 pages, and the page tells you when a file was cut. You can raise this with `MAX_ATTACHMENT_CHARS`, for example to `100000` for a hosted model with a large context.

**With Ollama, give the model more room first.** By default it may read only about 4,096 tokens and drop the rest without a warning. Hindi text and files full of numbers can pass that limit even at 8,000 characters. To fix this:

1. Set the environment variable `OLLAMA_CONTEXT_LENGTH` to `16384` and restart Ollama. This uses more memory.
2. For longer files, set `MAX_ATTACHMENT_CHARS=40000` in `.env`. Keep `8000` for Hindi or number-heavy files.

## Privacy and security

- Chats, including the text of attached files, are stored **unencrypted in your browser** until you delete them. They don't sync between devices.
- The server doesn't keep your files or chats.
- With OpenAI, Grok or Gemini, your messages and file text are sent to that company.
- **The app has no login.** Running it with `--host 0.0.0.0` lets anyone who can reach your computer use it, and spend your API credits. Put it behind a login before sharing it.

## Settings

| Variable | Default | What it does |
|----------|---------|--------------|
| `LLM_PROVIDER` | `local` | `local`, `openai`, `grok` or `gemini` |
| `MAX_OUTPUT_TOKENS` | `2048` | Longest reply (all except `local`) |
| `MAX_ATTACHMENT_CHARS` | `8000` | Most file text sent with a message |
| `OPENAI_API_KEY` | | OpenAI key, or any text for Ollama |
| `OPENAI_MODEL` | `gpt-4o-mini` | Model name |
| `OPENAI_BASE_URL` | | Address of another OpenAI-compatible server, such as Ollama |
| `GROK_API_KEY` | | xAI key |
| `GROK_MODEL` | `grok-2-latest` | Model name |
| `GROK_BASE_URL` | `https://api.x.ai/v1` | xAI address |
| `GEMINI_API_KEY` | | Google AI key |
| `GEMINI_MODEL` | `gemini-2.0-flash` | Model name |
| `GEMINI_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta/openai` | Gemini address |
| `LOCAL_MODEL_NAME` | `google/flan-t5-base` | Hugging Face model for `local` |
| `LOCAL_MAX_NEW_TOKENS` | `200` | Longest reply for `local` |

## Troubleshooting

| Problem | What to do |
|---------|------------|
| "Couldn't reach the model" | Check that Ollama is running and `OPENAI_BASE_URL` is right. Outside Docker, use `localhost`. |
| "The model provider rejected the API key" | Check the key in `.env`, then restart the app. |
| "The configured model wasn't found" | Check the model name. For Ollama, run `ollama list`. |
| "Model not set up" in the header | Send a message to see the reason. It is often a missing API key. |
| Port 8000 is already in use | Add `--port 8001` and open that address instead. |
| Replies are slow or memory runs out | Use a smaller model or a hosted provider. |
| `ModuleNotFoundError` | Activate the virtual environment and run `pip install -r requirements.txt` again. |

## Development

```
app/
  main.py           Web server and API
  llm_service.py    Talks to the model providers
  attachments.py    Reads text from files
  config.py         Settings
  schemas.py        Request and response formats
static/             Page script and styles
  vendor/           Bundled libraries and font: marked, DOMPurify, Inter
templates/          The page
tests/              Backend tests
docs/               Screenshots and design notes
```

Run the tests:

```bash
python -m unittest discover tests
```

| Endpoint | Purpose |
|----------|---------|
| `GET /api/info` | Current model, and whether it is ready |
| `POST /api/chat/stream` | Reply as it is written, one JSON event per line |
| `POST /api/chat` | Whole reply at once |
| `POST /api/attachments?name=…` | Text of one file, sent as the request body |

Interactive API docs are at <http://127.0.0.1:8000/docs>.
