"""Application configuration and storage paths.

환경 변수로 바꿀 수 있는 것:
- FIGURE_DB_DATA: 데이터 폴더(기본 `<저장소>/data`). 시험할 때 실제 데이터를 건드리지 않으려고 쓴다.
- FIGURE_DB_ENV_FILE: 키를 읽을 .env 경로(기본 `<저장소>/.env`).
- FIGURE_DB_ALLOWED_ORIGINS: 브라우저에서 이 API를 부를 수 있는 출처(쉼표로 구분).
- FIGURE_DB_ALLOWED_HOSTS: 받아들일 Host 헤더(쉼표로 구분). LAN에 열 때만 더한다.
- FIGURE_DB_MAX_UPLOAD_MB: 업로드 한 장의 최대 크기(기본 40).
- GEMINI_MODEL: Gemini 모델 이름.
- FIGURE_DB_MATTING_DEVICE: 누끼를 돌릴 곳. auto(기본) | gpu | cpu.
- FIGURE_DB_MATTING_GPU_MB: 누끼가 쓸 VRAM 상한(기본 6144).
"""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[2]
ENV_PATH = Path(os.getenv("FIGURE_DB_ENV_FILE") or BASE_DIR / ".env")
load_dotenv(ENV_PATH)

DATA_DIR = Path(os.getenv("FIGURE_DB_DATA") or BASE_DIR / "data").resolve()
MEDIA_DIR = DATA_DIR / "media"
DB_PATH = DATA_DIR / "figure_db.sqlite"

DATA_DIR.mkdir(parents=True, exist_ok=True)
MEDIA_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_GEMINI_MODEL = "gemini-3.8-flash"
DEFAULT_ORIGINS = ("http://127.0.0.1:5173", "http://localhost:5173")
DEFAULT_HOSTS = ("127.0.0.1", "localhost")


def _csv_env(name: str) -> list[str]:
    return [v.strip() for v in os.getenv(name, "").split(",") if v.strip()]


def allowed_origins() -> list[str]:
    return [*DEFAULT_ORIGINS, *(o.rstrip("/") for o in _csv_env("FIGURE_DB_ALLOWED_ORIGINS"))]


def allowed_hosts() -> list[str]:
    return [*DEFAULT_HOSTS, *_csv_env("FIGURE_DB_ALLOWED_HOSTS")]


def max_upload_bytes() -> int:
    try:
        mb = float(os.getenv("FIGURE_DB_MAX_UPLOAD_MB", "40"))
    except ValueError:
        mb = 40.0
    return int(max(1.0, mb) * 1024 * 1024)


def get_env_settings() -> dict[str, str]:
    """Read current keys dynamically (re-loading .env if updated)."""
    load_dotenv(ENV_PATH, override=True)
    return {
        "gemini_api_key": os.getenv("GEMINI_API_KEY", "").strip(),
        "gemini_model": os.getenv("GEMINI_MODEL", "").strip() or DEFAULT_GEMINI_MODEL,
        "serpapi_api_key": os.getenv("SERPAPI_API_KEY", "").strip(),
        "notion_token": os.getenv("NOTION_TOKEN", "").strip(),
        "notion_database_id": os.getenv("NOTION_DATABASE_ID", "").strip(),
    }
