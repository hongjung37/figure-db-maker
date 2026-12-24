"""키를 읽는 순서와, 읽는 일이 프로세스 환경 변수를 건드리지 않는지 본다."""

from __future__ import annotations

import os

import pytest

from backend.app import config


@pytest.fixture()
def env_file(tmp_path, monkeypatch):
    path = tmp_path / ".env"
    monkeypatch.setattr(config, "ENV_PATH", path)
    monkeypatch.setattr(config, "_SHELL_ENV", {})
    return path


def test_env_file_changes_are_picked_up_without_touching_os_environ(env_file):
    before = dict(os.environ)
    assert config.get_env_settings()["gemini_api_key"] == ""  # 파일이 없어도 된다

    env_file.write_text("GEMINI_API_KEY= first \nFIGURE_DB_MAX_UPLOAD_MB=1\n", encoding="utf-8")
    assert config.get_env_settings()["gemini_api_key"] == "first"
    env_file.write_text("GEMINI_API_KEY=second\n", encoding="utf-8")
    assert config.get_env_settings()["gemini_api_key"] == "second"
    env_file.write_text("", encoding="utf-8")
    assert config.get_env_settings()["gemini_api_key"] == ""  # 지운 키가 남아 있지 않다

    assert dict(os.environ) == before


def test_shell_variables_win_over_env_file(env_file, monkeypatch):
    env_file.write_text("GEMINI_API_KEY=file\nSERPAPI_API_KEY=file\nGEMINI_MODEL=file-model\n", encoding="utf-8")
    monkeypatch.setattr(config, "_SHELL_ENV", {"GEMINI_API_KEY": "shell", "SERPAPI_API_KEY": "  "})
    env = config.get_env_settings()
    assert env["gemini_api_key"] == "shell"
    assert env["serpapi_api_key"] == "file"  # 빈 값은 정하지 않은 것으로 본다
    assert env["gemini_model"] == "file-model"
