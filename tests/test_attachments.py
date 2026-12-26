import io
import os
import unittest
from unittest.mock import MagicMock, patch

os.environ["LLM_PROVIDER"] = "openai"
os.environ["OPENAI_API_KEY"] = "test"
os.environ["OPENAI_MODEL"] = "test-model"

from fastapi.testclient import TestClient
from pypdf import PdfReader, PdfWriter

from app import main


def make_pdf(*pages, password=None, owner=None):
    """Build a small PDF by hand, one line of text per page."""
    kids = " ".join(f"{4 + i * 2} 0 R" for i in range(len(pages)))
    objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    for i, text in enumerate(pages):
        stream = f"BT /F1 12 Tf 40 700 Td ({text}) Tj ET" if text else ""
        objects.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents {5 + i * 2} 0 R "
            "/Resources << /Font << /F1 3 0 R >> >> >>"
        )
        objects.append(f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream")
    out, offsets = "%PDF-1.4\n", []
    for number, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n{body}\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n"
    out += "".join(f"{offset:010} 00000 n \n" for offset in offsets)
    out += f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF"
    data = out.encode("latin-1")
    if password is None:
        return data
    writer = PdfWriter(clone_from=PdfReader(io.BytesIO(data)))
    writer.encrypt(password, owner, algorithm="AES-256")
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


class AttachmentTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)

    def upload(self, data, name="a.txt"):
        return self.client.post("/api/attachments", params={"name": name}, content=data)

    def assertRefused(self, data, words, status=422):
        response = self.upload(data)
        self.assertEqual(response.status_code, status)
        self.assertIn(words, response.json()["detail"])

    def test_text_file(self):
        self.assertEqual(
            self.upload("h\u00e9llo\r\nworld".encode(), "n\u00f6te & 1.txt").json(),
            {"name": "n\u00f6te & 1.txt", "text": "h\u00e9llo\nworld", "truncated": False},
        )

    def test_other_encodings(self):
        for encoding in ("utf-8-sig", "utf-16", "cp1252"):
            with self.subTest(encoding):
                self.assertEqual(self.upload("caf\u00e9".encode(encoding)).json()["text"], "caf\u00e9")

    def test_pdf(self):
        text = self.upload(make_pdf("First page", "Second page"), "a.pdf").json()["text"]
        self.assertEqual(text, "First page\n\nSecond page")

    def test_long_files_are_cut_and_reported(self):
        with patch.object(main.settings, "MAX_ATTACHMENT_CHARS", 12):
            for data in (b"x" * 50, make_pdf("x" * 10, "y" * 10, "z" * 10)):
                result = self.upload(data).json()
                self.assertTrue(result["truncated"])
                self.assertLessEqual(len(result["text"]), 12)

    def test_pdf_locked_only_for_editing_opens(self):
        self.assertEqual(self.upload(make_pdf("Open", password="", owner="o")).json()["text"], "Open")

    def test_refusals(self):
        self.assertRefused(b"", "empty")
        self.assertRefused(b"  \n ", "empty")
        self.assertRefused(b"\x89PNG\x00\x01", "Only text files and PDFs")
        self.assertRefused(make_pdf(""), "may be a scan")
        self.assertRefused(make_pdf("Secret", password="pw"), "password-protected")
        self.assertRefused(b"%PDF-1.4\ngarbage", "couldn't be read")

    def test_too_large(self):
        with patch.object(main, "MAX_FILE_BYTES", 10):
            self.assertRefused(b"x" * 11, "larger than", 413)


class ChatWithFilesTests(unittest.TestCase):
    def sent(self, limit=1000, **body):
        llm = MagicMock()
        with patch.object(main.llm_service, "_openai_client", llm), patch.object(
            main.settings, "MAX_ATTACHMENT_CHARS", limit
        ):
            response = TestClient(main.app).post("/api/chat/stream", json=body)
        self.assertEqual(response.status_code, 200)
        return [m["content"] for m in llm.chat.completions.create.call_args.kwargs["messages"][1:]]

    def test_file_text_comes_before_the_question(self):
        (content,) = self.sent(message="Why?", files=[{"name": "a.txt", "text": "BODY"}])
        self.assertIn('<file name="a.txt">\nBODY\n</file>', content)
        self.assertTrue(content.endswith("Why?"))

    def test_follow_up_questions_still_see_the_file(self):
        history = [
            {"role": "user", "content": "q", "files": [{"name": "a.txt", "text": "BODY"}]},
            {"role": "assistant", "content": "a"},
        ]
        sent = self.sent(message="And?", history=history)
        self.assertIn("BODY", sent[0])
        self.assertEqual(sent[1:], ["a", "And?"])

    def test_newest_file_wins_when_space_runs_out(self):
        old = [{"role": "user", "content": "q", "files": [{"name": "old", "text": "O" * 30}]}]
        sent = self.sent(40, message="m", files=[{"name": "new", "text": "N" * 30}], history=old)
        self.assertEqual(sent[1].count("N"), 30)
        self.assertIn("\n" + "O" * 10 + "\n[The rest", sent[0])


if __name__ == "__main__":
    unittest.main()
