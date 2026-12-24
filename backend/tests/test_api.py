from __future__ import annotations

import csv
import io
from urllib.parse import quote_plus

import pytest
import requests
from PIL import Image

from backend.app import config, db, main

from .conftest import image_bytes, media_files

JPEG = ("shelf.jpg", image_bytes(), "image/jpeg")


def test_data_dir_is_isolated():
    real = (config.BASE_DIR / "data").resolve()
    assert config.DATA_DIR != real
    assert real not in config.DATA_DIR.parents


# ---------------------------------------------------------------- 출처와 호스트


def test_foreign_origin_is_rejected(client):
    res = client.post("/api/detect", files={"file": JPEG}, headers={"Origin": "https://evil.example"})
    assert res.status_code == 403
    assert client.get("/api/health", headers={"Origin": "null"}).status_code == 403


def test_allowed_origin_and_no_origin_pass(client):
    assert client.get("/api/health").status_code == 200
    res = client.get("/api/health", headers={"Origin": "http://127.0.0.1:5173"})
    assert res.status_code == 200
    assert res.headers["access-control-allow-origin"] == "http://127.0.0.1:5173"


def test_unknown_host_is_rejected(client):
    assert client.get("/api/health", headers={"Host": "evil.example"}).status_code == 400


def test_v2_recognizes_this_server(client):
    # v2의 legacy-dino.ts는 title이 "Figure-DB"로 시작하는지 본다
    assert client.get("/openapi.json").json()["info"]["title"].startswith("Figure-DB")


# ---------------------------------------------------------------- 저장 없는 AI API


def test_detect_returns_boxes_and_stores_nothing(client, detect_calls):
    res = client.post("/api/detect", files={"file": JPEG}, data={"box_threshold": "0.2"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert (body["width"], body["height"]) == (120, 100)
    assert [b["box"] for b in body["boxes"]] == [[10, 10, 60, 80], [70, 20, 110, 90]]
    assert body["boxes"][0]["score"] == 0.9
    assert detect_calls[-1]["box_threshold"] == 0.2
    assert client.get("/api/scenes").json() == []
    assert media_files() == []


def test_detect_marks_printed_only_when_asked(client, monkeypatch):
    asked: list[list] = []

    def fake_scores(image, boxes):
        asked.append(boxes)
        return [0.02, main.printed.PRINTED_AT]

    monkeypatch.setattr(main.printed, "printed_scores", fake_scores)
    body = client.post("/api/detect", files={"file": JPEG}).json()
    assert asked == [] and body["printed_checked"] is False
    assert [b["printed"] for b in body["boxes"]] == [None, None]

    body = client.post("/api/detect", files={"file": JPEG}, data={"check_printed": "true"}).json()
    assert body["printed_checked"] is True
    # 그림으로 보여도 박스를 빼지 않는다. 뺄지는 부르는 쪽이 정한다
    assert [(b["printed"], b["printed_score"]) for b in body["boxes"]] == [(False, 0.02), (True, 0.1)]


def test_detect_still_works_when_printed_check_is_unavailable(client, monkeypatch):
    monkeypatch.setattr(main.printed, "printed_scores", lambda image, boxes: None)
    body = client.post("/api/detect", files={"file": JPEG}, data={"check_printed": "true"}).json()
    assert body["printed_checked"] is False and len(body["boxes"]) == 2


def test_detect_passes_custom_prompt(client, detect_calls):
    client.post("/api/detect", files={"file": JPEG}, data={"prompt": "Plush Toy, robot"})
    assert detect_calls[-1]["prompt"] == "plush toy . robot ."
    client.post("/api/detect", files={"file": JPEG})
    assert detect_calls[-1]["prompt"] == main.vision.DEFAULT_PROMPT


def test_detect_rejects_bad_input(client, monkeypatch):
    assert client.post("/api/detect", files={"file": ("a.jpg", b"not an image", "image/jpeg")}).status_code == 400
    assert client.post("/api/detect", files={"file": ("a.jpg", b"", "image/jpeg")}).status_code == 400
    assert client.post("/api/detect", files={"file": JPEG}, data={"box_threshold": "3"}).status_code == 422
    monkeypatch.setenv("FIGURE_DB_MAX_UPLOAD_MB", "1")
    big = b"\xff" * (1024 * 1024 + 10)
    assert client.post("/api/detect", files={"file": ("a.jpg", big, "image/jpeg")}).status_code == 413


def test_matting_formats(client):
    res = client.post("/api/matting", files={"file": JPEG})
    assert res.status_code == 200 and res.headers["content-type"] == "image/png"
    out = Image.open(io.BytesIO(res.content))
    assert out.mode == "RGBA" and out.size == (120, 100) and out.getpixel((0, 0))[3] == 0

    res = client.post("/api/matting", files={"file": JPEG}, data={"background": "white"})
    assert res.headers["content-type"] == "image/jpeg"
    assert Image.open(io.BytesIO(res.content)).getpixel((0, 0))[0] > 240
    assert media_files() == []


def test_identify_without_key_is_400(client):
    res = client.post("/api/identify", files={"file": JPEG}, data={"provider": "gemini"})
    assert res.status_code == 400
    assert "GEMINI_API_KEY" in res.json()["detail"]


def test_identify_both_without_any_key_is_400(client):
    res = client.post("/api/identify", files={"file": JPEG}, data={"provider": "both"})
    assert res.status_code == 400
    assert "GEMINI_API_KEY" in res.json()["detail"] and "SERPAPI_API_KEY" in res.json()["detail"]


def test_identify_both_merges_and_reports_partial_failure(client, providers):
    res = client.post("/api/identify", files={"file": JPEG}, data={"provider": "both", "top_k": "2"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert [c["provider"] for c in body["candidates"]] == ["gemini", "gemini", "serpapi", "serpapi"]
    assert body["errors"] == {}

    providers["serpapi"].fail = True
    body = client.post("/api/identify", files={"file": JPEG}, data={"provider": "both"}).json()
    assert {c["provider"] for c in body["candidates"]} == {"gemini"}
    assert "serpapi down" in body["errors"]["serpapi"]

    providers["gemini"].fail = True
    assert client.post("/api/identify", files={"file": JPEG}, data={"provider": "both"}).status_code == 502
    assert client.get("/api/scenes").json() == []


def test_capabilities(client):
    body = client.get("/api/capabilities").json()
    assert body["api_version"] == main.API_VERSION
    assert body["device"] in ("cuda", "cpu")
    assert body["identify_providers"] == []  # 테스트에는 키가 없다
    assert body["detector_loaded"] is False
    assert isinstance(body["printed_check"], bool)


# ---------------------------------------------------------------- 사진


def test_upload_creates_scene_items_and_crops(scene):
    assert (scene["width"], scene["height"]) == (120, 100)
    assert [i["box"] for i in scene["items"]] == [[10, 10, 60, 80], [70, 20, 110, 90]]
    assert all(i["status_state"] == "detected" and i["white_crop_url"] is None for i in scene["items"])
    files = media_files()
    assert f"{scene['id']}/original.jpg" in files
    assert len([f for f in files if "/raw/" in f]) == 2


def test_failed_detection_leaves_nothing_behind(client, monkeypatch):
    def boom(*_, **__):
        raise RuntimeError("CUDA out of memory")

    monkeypatch.setattr(main.vision, "detect_boxes", boom)
    res = client.post("/api/scenes", files={"file": JPEG})
    assert res.status_code == 500 and "CUDA out of memory" in res.json()["detail"]
    assert client.get("/api/scenes").json() == []
    assert list(config.MEDIA_DIR.iterdir()) == []


def test_upload_rejects_non_image_without_leftovers(client):
    assert client.post("/api/scenes", files={"file": ("a.txt", b"hello", "text/plain")}).status_code == 400
    assert list(config.MEDIA_DIR.iterdir()) == []


def test_delete_scene_guards_confirmed_items(client, scene):
    sid = scene["id"]
    item_id = scene["items"][0]["id"]
    client.patch(f"/api/items/{item_id}", json={"status_state": "confirmed", "purchase_price": 72000})

    res = client.delete(f"/api/scenes/{sid}")
    assert res.status_code == 409 and "1개" in res.json()["detail"]
    assert len(client.get("/api/scenes").json()) == 1

    assert client.delete(f"/api/scenes/{sid}", params={"force": "true"}).status_code == 200
    assert client.get("/api/scenes").json() == []
    assert media_files() == []


def test_delete_scene_without_confirmed_needs_no_force(client, scene):
    # v2는 탐지 직후 force 없이 지운다
    assert client.delete(f"/api/scenes/{scene['id']}").status_code == 200
    assert client.delete(f"/api/scenes/{scene['id']}").status_code == 404


# ---------------------------------------------------------------- 박스


def test_patch_can_clear_price_and_location(client, scene):
    item_id = scene["items"][0]["id"]
    url = f"/api/items/{item_id}"
    body = client.patch(url, json={"purchase_price": 250000, "shelf_location": 2, "character_name": "엘"}).json()
    assert (body["purchase_price"], body["shelf_location"], body["character_name"]) == (250000, 2, "엘")

    body = client.patch(url, json={"purchase_price": None, "shelf_location": None}).json()
    assert body["purchase_price"] is None and body["shelf_location"] is None
    assert body["character_name"] == "엘"  # 보내지 않은 칸은 그대로


def test_patch_ignores_null_text_and_rejects_bad_values(client, scene):
    url = f"/api/items/{scene['items'][0]['id']}"
    client.patch(url, json={"character_name": "엘"})
    assert client.patch(url, json={"character_name": None}).json()["character_name"] == "엘"
    assert client.patch(url, json={"status_state": "whatever"}).status_code == 422
    assert client.patch(url, json={"purchase_price": -1}).status_code == 422
    assert client.patch("/api/items/nope", json={"character_name": "x"}).status_code == 404


def test_item_type_sets_major_category(client, scene):
    url = f"/api/items/{scene['items'][0]['id']}"
    assert client.patch(url, json={"item_type": "아크릴"}).json()["major_category"] == "소형·지류 굿즈"


def test_delete_item_removes_its_files(client, scene):
    item = scene["items"][0]
    crop = item["raw_crop_url"].removeprefix("/media/")
    assert crop in media_files()
    assert client.delete(f"/api/items/{item['id']}").status_code == 200
    assert crop not in media_files()
    assert client.delete(f"/api/items/{item['id']}").status_code == 404


def test_recrop_gives_new_url_and_drops_old_files(client, scene, providers):
    item = scene["items"][0]
    # 누끼까지 만든 뒤 영역을 다시 잡는다
    searched = client.post(f"/api/items/{item['id']}/search", json={"provider": "gemini", "variant": "white"}).json()
    old_raw = searched["raw_crop_url"].removeprefix("/media/")
    old_white = searched["white_crop_url"].removeprefix("/media/")
    assert {old_raw, old_white} <= set(media_files())

    res = client.patch(f"/api/items/{item['id']}/box", json={"box": [20, 20, 50, 60]})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["box"] == [20, 20, 50, 60]
    assert body["raw_crop_url"] != searched["raw_crop_url"]  # 브라우저가 새 크롭을 받는다
    assert body["white_crop_url"] is None
    files = set(media_files())
    assert old_raw not in files and old_white not in files
    assert body["raw_crop_url"].removeprefix("/media/") in files


def test_recrop_while_matting_drops_the_old_cutout(client, scene, providers, monkeypatch):
    item = scene["items"][0]
    url = f"/api/items/{item['id']}"
    real = main.vision.matting_rgba

    def slow_matting(image):
        # 누끼를 만드는 사이에 사용자가 영역을 다시 잡는다
        assert client.patch(f"{url}/box", json={"box": [20, 20, 50, 60]}).status_code == 200
        return real(image)

    monkeypatch.setattr(main.vision, "matting_rgba", slow_matting)
    res = client.post(f"{url}/search", json={"provider": "gemini", "variant": "white"})
    assert res.status_code == 502
    assert "다시 검색해 주세요" in res.json()["detail"]
    assert providers["gemini"].calls == 0  # 옛 영역의 사진으로 유료 검색을 하지 않는다

    row = db.get_item_row(item["id"])
    assert row["white_crop_path"] is None
    assert not [f for f in media_files() if "/white/" in f]

    # 다시 검색하면 새 영역으로 만든다
    monkeypatch.setattr(main.vision, "matting_rgba", real)
    body = client.post(f"{url}/search", json={"provider": "gemini", "variant": "white"}).json()
    stem = body["raw_crop_url"].rsplit("/", 1)[1]
    assert body["white_crop_url"].endswith(f"/white/{stem}")


def test_box_is_validated_and_clamped(client, scene):
    sid = scene["id"]
    assert client.post(f"/api/scenes/{sid}/items", json={"box": [50, 50, 10, 10]}).status_code == 422
    assert client.post(f"/api/scenes/{sid}/items", json={"box": [-5, 0, 10, 10]}).status_code == 422
    assert client.post(f"/api/scenes/{sid}/items", json={"box": [500, 500, 600, 600]}).status_code == 400
    body = client.post(f"/api/scenes/{sid}/items", json={"box": [100, 80, 999, 999]}).json()
    assert body["box"] == [100, 80, 120, 100]


# ---------------------------------------------------------------- 식별


def test_candidates_from_two_providers_are_merged(client, scene, providers):
    url = f"/api/items/{scene['items'][0]['id']}/search"
    first = client.post(url, json={"provider": "gemini", "variant": "raw", "top_k": 2}).json()
    assert [c["provider"] for c in first["candidates"]] == ["gemini", "gemini"]
    assert first["status_state"] == "identified"

    second = client.post(url, json={"provider": "serpapi", "variant": "raw", "top_k": 2}).json()
    assert [c["provider"] for c in second["candidates"]] == ["serpapi", "serpapi", "gemini", "gemini"]
    assert any(c["character_ko"] == "치노" for c in second["candidates"])  # Gemini의 한국어 이름이 남는다

    third = client.post(url, json={"provider": "gemini", "variant": "raw", "top_k": 1}).json()
    assert [c["provider"] for c in third["candidates"]] == ["gemini", "serpapi", "serpapi"]


def test_search_keeps_confirmed_state(client, scene, providers):
    item_id = scene["items"][0]["id"]
    client.patch(f"/api/items/{item_id}", json={"status_state": "confirmed"})
    body = client.post(f"/api/items/{item_id}/search", json={"provider": "gemini"}).json()
    assert body["status_state"] == "confirmed"


def test_search_failure_is_502_and_keeps_old_candidates(client, scene, providers):
    url = f"/api/items/{scene['items'][0]['id']}/search"
    client.post(url, json={"provider": "gemini"})
    providers["gemini"].fail = True
    assert client.post(url, json={"provider": "gemini"}).status_code == 502
    item = client.get(f"/api/scenes/{scene['id']}").json()["items"][0]
    assert len(item["candidates"]) == 3


def test_batch_default_skips_already_identified_and_confirmed(client, scene, providers):
    a, b = (i["id"] for i in scene["items"])
    client.patch(f"/api/items/{a}", json={"status_state": "confirmed"})

    res = client.post(f"/api/scenes/{scene['id']}/search-batch", json={"provider": "gemini"})
    assert res.status_code == 200, res.text
    assert [i["id"] for i in res.json()["items"]] == [b]
    assert providers["gemini"].calls == 1

    # 남은 것이 없으면 유료 검색을 돌리지 않는다
    res = client.post(f"/api/scenes/{scene['id']}/search-batch", json={"provider": "gemini"})
    assert res.json() == {"items": [], "errors": []}
    assert providers["gemini"].calls == 1


def test_batch_reports_partial_errors(client, scene, providers, monkeypatch):
    a, b = (i["id"] for i in scene["items"])
    real_search = providers["gemini"].search

    def flaky(image_path, top_k=3):
        if a in image_path.name:
            raise RuntimeError("quota exceeded")
        return real_search(image_path, top_k)

    monkeypatch.setattr(providers["gemini"], "search", flaky)
    body = client.post(f"/api/scenes/{scene['id']}/search-batch", json={"provider": "gemini"}).json()
    assert body["errors"] == [{"item_id": a, "error": "quota exceeded"}]
    states = {i["id"]: i["status_state"] for i in body["items"]}
    assert states == {a: "detected", b: "identified"}


def test_batch_all_failed_is_502_and_missing_key_is_400(client, scene, providers):
    providers["gemini"].fail = True
    assert client.post(f"/api/scenes/{scene['id']}/search-batch", json={"provider": "gemini"}).status_code == 502


SECRET = "serp+secret/key=="


@pytest.mark.parametrize(
    ("reply", "expected"),
    [
        (401, "SERPAPI_API_KEY"),
        (429, "한도"),
        (500, "500"),
        ("<html>", "읽지 못했습니다"),
        (requests.Timeout, "제때"),
        (requests.ConnectionError, "연결하지 못했습니다"),
    ],
)
def test_serpapi_errors_never_show_the_key(client, scene, monkeypatch, reply, expected):
    """키는 요청 주소에 들어간다. requests의 오류 문구에는 그 주소가 통째로 섞인다."""
    sent: list[str] = []

    def send(self, request, **_):
        if request.url.endswith("/image"):
            status, content = 200, b'{"image_id": "abc"}'
        else:
            sent.append(request.url)
            if isinstance(reply, type):
                raise reply(f"Max retries exceeded with url: {request.url}", request=request)
            status, content = (reply, b"{}") if isinstance(reply, int) else (200, reply.encode())
        res = requests.Response()
        res.status_code, res._content, res.url, res.request = status, content, request.url, request
        return res

    monkeypatch.setattr(requests.Session, "send", send)
    monkeypatch.setattr(main, "get_env_settings", lambda: {"serpapi_api_key": SECRET})
    item = scene["items"][0]["id"]
    photo = {"file": ("a.jpg", image_bytes(), "image/jpeg")}
    answers = [
        client.post("/api/identify", files=photo, data={"provider": "serpapi"}),
        client.post(f"/api/items/{item}/search", json={"provider": "serpapi", "variant": "raw"}),
        client.post(f"/api/scenes/{scene['id']}/search-batch", json={"provider": "serpapi", "variant": "raw"}),
    ]
    assert len(sent) == 4 and all(quote_plus(SECRET) in url for url in sent)
    for res in answers:
        assert res.status_code == 502
        detail = res.json()["detail"]
        assert expected in detail
        for leaked in (SECRET, quote_plus(SECRET), "api_key=", "serpapi.com"):
            assert leaked not in detail


def test_batch_without_key_is_400(client, scene):
    res = client.post(f"/api/scenes/{scene['id']}/search-batch", json={"provider": "serpapi"})
    assert res.status_code == 400 and "SERPAPI_API_KEY" in res.json()["detail"]


def test_empty_result_does_not_mark_identified(client, scene, providers, monkeypatch):
    monkeypatch.setattr(providers["gemini"], "search", lambda image_path, top_k=3: [])
    body = client.post(f"/api/items/{scene['items'][0]['id']}/search", json={"provider": "gemini"}).json()
    assert body["candidates"] == [] and body["status_state"] == "detected"


def test_old_candidates_without_provider_survive_merge():
    old = [
        {"title": "넨도로이드 치노", "character_ko": "치노", "source_domain": "gemini"},
        {"title": "Nendoroid Chino", "character_ko": "", "source_domain": "goodsmile.info"},
    ]
    merged = db.merge_candidates(old, [{"title": "new lens"}], "serpapi")
    assert [(c["title"], c["provider"]) for c in merged] == [("new lens", "serpapi"), ("넨도로이드 치노", "gemini")]


# ---------------------------------------------------------------- 내보내기


def test_csv_export_keeps_spreadsheets_from_running_formulas(client, scene):
    item_id = scene["items"][0]["id"]
    fields = {
        "character_name": "=1+1", "series_name": "@SUM(A1)", "product_title": "-무제-", "genre": "애니=게임",
        "purchase_price": 72000, "shelf_location": 2, "status_state": "confirmed",
    }
    assert client.patch(f"/api/items/{item_id}", json=fields).status_code == 200
    text = client.get("/api/export/csv").content.decode("utf-8-sig")
    [row] = csv.DictReader(io.StringIO(text))
    # v2의 가져오기(io.ts의 unguard)가 떼어 내는 것과 같은 모양이어야 한다
    assert (row["유형"], row["관련 작품"], row["제품명"]) == ("'=1+1", "'@SUM(A1)", "'-무제-")
    assert row["장르"] == "애니=게임"
    assert (float(row["산 가격"]), float(row["위치"])) == (72000, 2)
