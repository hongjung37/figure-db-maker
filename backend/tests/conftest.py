"""테스트는 임시 폴더만 쓴다. 실제 data/와 .env, GPU 모델, 유료 API는 건드리지 않는다."""

from __future__ import annotations

import io
import os
import shutil
import tempfile

# backend.app이 불리기 전에 정해야 한다 (config가 불릴 때 경로가 굳는다)
_TMP = tempfile.mkdtemp(prefix="figure-db-test-")
os.environ["FIGURE_DB_DATA"] = _TMP
os.environ["FIGURE_DB_ENV_FILE"] = os.path.join(_TMP, "none.env")
for _key in ("GEMINI_API_KEY", "SERPAPI_API_KEY", "NOTION_TOKEN", "NOTION_DATABASE_ID", "GEMINI_MODEL"):
    os.environ.pop(_key, None)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

from backend.app import config, db, main  # noqa: E402

FAKE_BOXES = [([10, 10, 60, 80], 0.9, "anime figure"), ([70, 20, 110, 90], 0.5, "doll")]


def image_bytes(width: int = 120, height: int = 100, fmt: str = "JPEG") -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), (200, 120, 40)).save(buf, format=fmt)
    return buf.getvalue()


class FakeProvider:
    """실제 검색 대신 정해진 후보를 돌려준다."""

    def __init__(self, name: str, fail: bool = False):
        self.name = name
        self.fail = fail
        self.calls = 0

    def search(self, image_path, top_k: int = 3):
        self.calls += 1
        assert image_path.exists()
        if self.fail:
            raise RuntimeError(f"{self.name} down")
        korean = self.name == "gemini"
        return [
            {
                "title": f"{self.name} result {i}",
                "url": f"https://example.com/{self.name}/{i}",
                "source_domain": "example.com",
                "thumbnail": None,
                "score": 10.0 - i,
                "inferred_type": "넨도로이드",
                "character_ko": "치노" if korean else "",
                "series_ko": "주문은 토끼입니까?" if korean else "",
            }
            for i in range(top_k)
        ]


@pytest.fixture()
def providers(monkeypatch):
    """main.build_provider를 가짜로 바꾼다. providers['gemini'].fail = True로 실패를 흉내 낸다."""
    fakes = {"gemini": FakeProvider("gemini"), "serpapi": FakeProvider("serpapi")}
    monkeypatch.setattr(main, "build_provider", lambda name, env: fakes[name])
    return fakes


@pytest.fixture()
def detect_calls(monkeypatch):
    calls: list[dict] = []

    def fake_detect(image, prompt=None, box_threshold=0.28, **_):
        calls.append({"size": image.size, "prompt": prompt, "box_threshold": box_threshold})
        return [(list(box), score, label) for box, score, label in FAKE_BOXES]

    def fake_matting(image):
        rgba = image.convert("RGBA")
        rgba.putpixel((0, 0), (0, 0, 0, 0))
        return rgba

    monkeypatch.setattr(main.vision, "detect_boxes", fake_detect)
    monkeypatch.setattr(main.vision, "matting_rgba", fake_matting)
    return calls


@pytest.fixture()
def client(detect_calls):
    with TestClient(main.app, base_url="http://127.0.0.1:8000") as c:
        with db.get_conn() as conn:
            conn.execute("DELETE FROM scenes")
        shutil.rmtree(config.MEDIA_DIR, ignore_errors=True)
        config.MEDIA_DIR.mkdir(parents=True, exist_ok=True)
        yield c


@pytest.fixture()
def scene(client):
    """박스 두 개가 든 사진 한 장."""
    res = client.post("/api/scenes", files={"file": ("shelf.jpg", image_bytes(), "image/jpeg")})
    assert res.status_code == 200, res.text
    return res.json()


def media_files() -> list[str]:
    return sorted(
        str(p.relative_to(config.MEDIA_DIR)).replace("\\", "/")
        for p in config.MEDIA_DIR.rglob("*")
        if p.is_file()
    )


def pytest_sessionfinish(session, exitstatus):
    shutil.rmtree(_TMP, ignore_errors=True)
