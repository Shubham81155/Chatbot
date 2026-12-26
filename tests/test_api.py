import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

# Real environment variables win over .env, so tests never load a local model.
os.environ["LLM_PROVIDER"] = "openai"
os.environ["OPENAI_API_KEY"] = "test"
os.environ["OPENAI_MODEL"] = "test-model"

import httpx
import openai
from fastapi.testclient import TestClient

from app import main

ROOT = Path(__file__).resolve().parent.parent


def chunk(text=None, finish=None):
    return SimpleNamespace(
        choices=[SimpleNamespace(delta=SimpleNamespace(content=text), finish_reason=finish)]
    )


def fake_stream(chunks):
    stream = MagicMock()
    stream.__enter__.return_value = iter(chunks)
    return stream


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)
        self.llm = MagicMock()
        patcher = patch.object(main.llm_service, "_openai_client", self.llm)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.create = self.llm.chat.completions.create

    def events(self, **body):
        response = self.client.post("/api/chat/stream", json=body)
        self.assertEqual(response.status_code, 200)
        return [json.loads(line) for line in response.text.splitlines()]

    def test_streams_deltas_then_done(self):
        # A chunk without choices (usage) must not break the stream.
        self.create.return_value = fake_stream(
            [chunk("Hel"), chunk("lo\n"), SimpleNamespace(choices=[]), chunk(finish="stop")]
        )
        self.assertEqual(
            self.events(message="hi"),
            [
                {"type": "delta", "text": "Hel"},
                {"type": "delta", "text": "lo\n"},
                {"type": "done", "truncated": False},
            ],
        )

    def test_reports_truncation(self):
        self.create.return_value = fake_stream([chunk("x"), chunk(finish="length")])
        self.assertEqual(self.events(message="hi")[-1], {"type": "done", "truncated": True})

    def test_message_is_sent_once_after_history(self):
        self.create.return_value = fake_stream([chunk("x")])
        self.events(message="now", history=[{"role": "user", "content": "before"}])
        sent = self.create.call_args.kwargs["messages"]
        self.assertEqual([m["content"] for m in sent[1:]], ["before", "now"])

    def test_connection_failure_is_plain_language(self):
        self.create.side_effect = openai.APIConnectionError(
            request=httpx.Request("POST", "http://secret-host/v1")
        )
        with self.assertLogs("app.main", "ERROR"):
            (event,) = self.events(message="hi")
        self.assertEqual(event["type"], "error")
        self.assertIn("reach the model", event["message"])

    def test_unexpected_failure_hides_internals(self):
        self.create.side_effect = RuntimeError("secret detail")
        with self.assertLogs("app.main", "ERROR"):
            (event,) = self.events(message="hi")
            response = self.client.post("/api/chat", json={"message": "hi"})
        self.assertNotIn("secret", event["message"])
        self.assertEqual(response.status_code, 500)
        self.assertNotIn("secret", response.text)

    def test_plain_chat_endpoint_still_works(self):
        self.create.return_value = SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content="hey"))]
        )
        response = self.client.post("/api/chat", json={"message": "hi"})
        self.assertEqual(
            response.json(), {"reply": "hey", "provider": "openai", "model": "test-model"}
        )

    def test_info(self):
        self.assertEqual(
            self.client.get("/api/info").json(),
            {
                "provider": "openai",
                "model": "test-model",
                "ready": True,
                "attachment_chars": main.settings.MAX_ATTACHMENT_CHARS,
            },
        )

    def test_not_ready(self):
        with patch.object(main, "llm_service", None), patch.object(main, "startup_error", "no key"):
            self.assertFalse(self.client.get("/api/info").json()["ready"])
            (event,) = self.events(message="hi")
        self.assertIn("no key", event["message"])


class ConfigTests(unittest.TestCase):
    def test_env_file_is_applied(self):
        with tempfile.TemporaryDirectory() as tmp:
            pkg = Path(tmp) / "app"
            pkg.mkdir()
            (pkg / "__init__.py").touch()
            (pkg / "config.py").write_bytes((ROOT / "app" / "config.py").read_bytes())
            (Path(tmp) / ".env").write_text("LLM_PROVIDER=gemini\n")
            env = {k: v for k, v in os.environ.items() if k != "LLM_PROVIDER"}
            out = subprocess.check_output(
                [sys.executable, "-c", "from app.config import settings; print(settings.LLM_PROVIDER)"],
                cwd=tmp, env=env, text=True,
            )
        self.assertEqual(out.strip(), "gemini")


if __name__ == "__main__":
    unittest.main()
