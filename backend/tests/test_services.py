from __future__ import annotations

import pytest
from PIL import Image

from backend.app.services import search, vision


def test_parse_candidates_ignores_fences_prose_and_citation_marks():
    text = '찾았습니다 [1].\n```json\n[{"title": "A"}, {"title": "B"}]\n```\n출처 [2]'
    assert [c["title"] for c in search.parse_candidates(text)] == ["A", "B"]


def test_parse_candidates_edge_cases():
    assert search.parse_candidates("") == []
    assert search.parse_candidates("[]") == []
    assert search.parse_candidates('{"title": "solo"}') == [{"title": "solo"}]
    with pytest.raises(search.UnreadableResponseError):
        search.parse_candidates("잘 모르겠습니다.")
    with pytest.raises(search.UnreadableResponseError):
        search.parse_candidates('["문자열", "배열"]')


def test_goods_type_falls_back_to_title_when_unknown():
    assert search.normalize_goods_type("넨도로이드", "anything") == "넨도로이드"
    assert search.normalize_goods_type("스케일 피규어", "ALTER 1/7 scale") == "스케일피규어"
    assert search.normalize_goods_type("", "수수께끼") == "기타"


def test_build_provider_needs_keys():
    with pytest.raises(search.ProviderNotConfiguredError):
        search.build_provider("gemini", {"gemini_api_key": ""})
    with pytest.raises(search.ProviderNotConfiguredError):
        search.build_provider("bing", {})
    assert search.build_provider("serpapi", {"serpapi_api_key": "k"}).name == "serpapi"


def test_normalize_prompt():
    assert vision.normalize_prompt(None) == vision.DEFAULT_PROMPT
    assert vision.normalize_prompt("  ") == vision.DEFAULT_PROMPT
    assert vision.normalize_prompt("Anime Figure, doll.") == "anime figure . doll ."


def test_clamp_box():
    assert vision.clamp_box([-10, 5, 50, 500], 100, 100) == [0, 5, 50, 100]
    assert vision.clamp_box([200, 200, 300, 300], 100, 100) is None


def test_invalid_image_bytes():
    with pytest.raises(vision.InvalidImageError):
        vision.load_image_bytes(b"nope")


# ---------------------------------------------------------------- 그림 가리기


def test_printed_check_falls_back_to_none(monkeypatch):
    from backend.app.services import printed

    image = Image.new("RGB", (400, 300))
    monkeypatch.setenv("FIGURE_DB_PRINTED_CHECK", "off")
    assert printed.printed_scores(image, [[0, 0, 10, 10]]) is None

    monkeypatch.setattr(printed, "enabled", lambda: True)
    monkeypatch.setattr(printed.torch.cuda, "empty_cache", lambda: None)
    assert printed.printed_scores(image, []) == []

    def no_model():
        raise OSError("model is not cached")

    monkeypatch.setattr(printed, "_load", no_model)
    assert printed.printed_scores(image, [[0, 0, 10, 10]]) is None
    monkeypatch.setattr(printed, "_load", lambda: False)
    assert printed.printed_scores(image, [[0, 0, 10, 10]]) is None


def test_printed_scores_keep_box_order(monkeypatch):
    from backend.app.services import printed

    monkeypatch.setattr(printed, "enabled", lambda: True)
    monkeypatch.setattr(printed, "_load", lambda: True)
    monkeypatch.setattr(printed.torch.cuda, "empty_cache", lambda: None)
    monkeypatch.setattr(printed, "_score_batch", lambda crops: [c.width / 1000 for c in crops])
    boxes = [[0, 0, 100 + i, 200] for i in range(printed.BATCH + 3)]
    scores = printed.printed_scores(Image.new("RGB", (400, 300)), boxes)
    assert len(scores) == len(boxes) and scores == sorted(scores)


def test_printed_crop_pads_and_stays_inside():
    from backend.app.services import printed

    image = Image.new("RGB", (1000, 1000))
    assert printed.crop(image, [100, 100, 200, 300]).size == (116, 232)
    assert printed.crop(image, [0, 0, 1000, 1000]).size == (448, 448)
    assert min(printed.crop(image, [0, 0, 20, 40]).size) >= 64
