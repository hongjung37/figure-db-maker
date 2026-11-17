"""Application configuration and storage paths."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BASE_DIR / ".env")

DATA_DIR = BASE_DIR / "data"
MEDIA_DIR = DATA_DIR / "media"
DB_PATH = DATA_DIR / "figure_db.sqlite"

DATA_DIR.mkdir(parents=True, exist_ok=True)
MEDIA_DIR.mkdir(parents=True, exist_ok=True)


def get_env_settings() -> dict[str, str]:
    """Read current keys dynamically (re-loading .env if updated)."""
    load_dotenv(BASE_DIR / ".env", override=True)
    return {
        "gemini_api_key": os.getenv("GEMINI_API_KEY", "").strip(),
        "serpapi_api_key": os.getenv("SERPAPI_API_KEY", "").strip(),
        "notion_token": os.getenv("NOTION_TOKEN", "").strip(),
        "notion_database_id": os.getenv("NOTION_DATABASE_ID", "").strip(),
    }
