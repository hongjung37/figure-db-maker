"""Notion 내보내기. 가짜 Notion이 실제 GOODS LIST와 같은 열 구조로 답하고, 받은 내용을 검사한다."""

from __future__ import annotations

import pytest

from backend.app import db
from backend.app.services import notion_export as ne

GOODS, ANIME = "a" * 32, "b" * 32
SCHEMA = {
    "유형": "title", "대분류": "select", "종류": "select", "장르": "select", "상태": "select", "선택": "select",
    "구매연도": "select", "산 가격": "number", "위치": "number", "캐릭터": "multi_select", "파일과 미디어": "files",
}


def title(text: str) -> dict:
    return {"type": "title", "title": [{"plain_text": text}]}


def goods(name: str, kind: str, characters: tuple = ()) -> dict:
    return {
        "id": f"row-{name}-{kind}",
        "url": f"https://app.notion.com/p/{len(name)}",
        "properties": {
            "유형": title(name),
            "종류": {"type": "select", "select": {"name": kind}},
            "캐릭터": {"type": "multi_select", "multi_select": [{"name": c} for c in characters]},
        },
    }


def anime(page_id: str, name: str, parent: str | None = None) -> dict:
    relation = [{"id": parent}] if parent else []
    return {"id": page_id, "properties": {"이름": title(name), "상위 항목": {"type": "relation", "relation": relation}}}


class Reply:
    def __init__(self, status: int, body: dict, headers: dict | None = None):
        self.status_code, self.body, self.headers = status, body, headers or {}
        self.ok = status < 400

    def json(self):
        return self.body


class FakeNotion:
    def __init__(self):
        self.rows = [goods("치노", "넨도로이드", ("치노",)), goods("엘 피규어", "스케일피규어", ("엘",))]
        self.anime = [
            anime("season", "제로의 사역마", parent="main"),
            anime("main", "제로의 사역마"),
            anime("re", "Re:제로부터 시작하는 이세계 생활"),
            anime("rabbit", "주문은 토끼입니까?"),
            anime("rabbit2", "주문은 토끼입니까?? (2기)", parent="rabbit"),
        ]
        self.created: list[dict] = []
        self.fail: dict[str, Reply] = {}
        self.limited = 0

    def request(self, method, url, headers=None, json=None, timeout=None):
        assert headers["Authorization"] == "Bearer secret"
        path = url.removeprefix(ne.NOTION_API_BASE)
        if self.limited:
            self.limited -= 1
            return Reply(429, {}, {"Retry-After": "1"})
        if path in self.fail:
            return self.fail[path]
        if (method, path) == ("GET", f"/databases/{GOODS}"):
            props = {name: {"type": kind} for name, kind in SCHEMA.items()}
            props["관련 작품"] = {"type": "relation", "relation": {"database_id": ANIME}}
            return Reply(200, {"properties": props})
        if path.endswith("/query"):
            pages = self.rows if GOODS in path else self.anime
            start = int(json.get("start_cursor") or 0)  # 두 개씩 끊어 여러 쪽을 읽는지 본다
            more = start + 2 < len(pages)
            return Reply(200, {"results": pages[start : start + 2], "has_more": more, "next_cursor": str(start + 2)})
        assert (method, path) == ("POST", "/pages")
        self.created.append(json)
        return Reply(200, {"id": f"new-{len(self.created)}", "url": "https://app.notion.com/p/new"})


@pytest.fixture()
def notion(monkeypatch):
    fake = FakeNotion()
    monkeypatch.setattr(ne.requests, "request", fake.request)
    monkeypatch.setattr(ne.time, "sleep", lambda seconds: None)
    return fake


def item(name: str, kind: str = "넨도로이드", series: str = "", **extra) -> dict:
    return {"id": name, "character_name": name, "item_type": kind, "series_name": series, **extra}


def test_rows_already_in_notion_are_held_back(notion):
    items = [item("카푸 치노"), item("치노", "스케일피규어"), item("엘리스", "스케일피규어"), item("신쿠")]
    result = ne.export_items_to_notion("secret", GOODS, items)
    # 넨도로이드 치노는 이미 있다. 스케일 치노는 다른 물건이고, 한 글자 '엘'이 '엘리스'를 막지 않는다
    assert [(s["item_id"], s["reason"], s["notion_title"]) for s in result["skipped"]] == [
        ("카푸 치노", "similar_exists", "치노")
    ]
    assert [e["item_id"] for e in result["exported"]] == ["치노", "엘리스", "신쿠"]


def test_similar_rows_can_be_created_on_request(notion):
    assert len(ne.export_items_to_notion("secret", GOODS, [item("치노")], include_similar=True)["exported"]) == 1
    again = item("치노", notion_page_id="old")  # 이미 내보낸 항목을 다시 만들겠다고 고른 경우
    assert len(ne.export_items_to_notion("secret", GOODS, [again])["exported"]) == 1


def test_relation_links_only_the_exact_parent_title(notion):
    items = [
        item("루이즈", series="제로의 사역마"),
        item("렘", series="제로"),
        item("샤로", series="주문은 토끼입니까??"),
    ]
    result = ne.export_items_to_notion("secret", GOODS, items)
    linked = [p["properties"].get("관련 작품", {}).get("relation") for p in notion.created]
    assert linked == [[{"id": "main"}], None, [{"id": "rabbit"}]]
    assert result["warnings"] == ["같은 제목을 하나로 정하지 못해 관련 작품을 비워 둔 작품: 제로"]


def test_payload_matches_the_goods_list_columns(notion):
    full = item(
        "신쿠", major_category="피규어", genre="애니", collection_status="보유", selection_flag="필요",
        purchase_year="2025", purchase_price=70000, shelf_location=1, thumbnail_url="https://example.com/a.jpg",
        reference_url=None,
    )
    ne.export_items_to_notion("secret", GOODS, [full])
    sent = notion.created[0]
    assert sent["parent"] == {"database_id": GOODS}
    kinds = {name: next(iter(value)) for name, value in sent["properties"].items()}
    assert kinds == {name: SCHEMA[name] for name in kinds}
    assert set(SCHEMA) - set(kinds) == {"캐릭터"}


def test_unreadable_relation_database_is_reported(notion):
    notion.fail[f"/databases/{ANIME}/query"] = Reply(404, {})
    result = ne.export_items_to_notion("secret", GOODS, [item("신쿠", series="로젠 메이든")])
    assert len(result["exported"]) == 1 and "관련 작품 데이터베이스를 읽지 못해" in result["warnings"][0]


def test_nothing_is_created_when_existing_rows_cannot_be_read(notion):
    notion.fail[f"/databases/{GOODS}/query"] = Reply(403, {"message": "no read access"})
    with pytest.raises(ne.NotionError, match="no read access"):
        ne.export_items_to_notion("secret", GOODS, [item("신쿠")])
    assert notion.created == []


def test_rate_limit_is_retried_and_item_errors_are_readable(notion):
    notion.limited = 2
    assert len(ne.export_items_to_notion("secret", GOODS, [item("신쿠")])["exported"]) == 1
    notion.fail["/pages"] = Reply(400, {"message": "종류 is expected to be select."})
    errors = ne.export_items_to_notion("secret", GOODS, [item("메구밍")])["errors"]
    assert "종류 is expected to be select." in errors[0]["error"]


@pytest.mark.parametrize("bad", ["../users", f"{GOODS}/../../users", f"{GOODS}?x=1", GOODS + "\u0661", "a" * 31, "g" * 32])
def test_database_id_cannot_change_the_request_path(notion, monkeypatch, bad):
    called = []
    monkeypatch.setattr(ne.requests, "request", lambda *a, **k: called.append(a))
    with pytest.raises(ne.InvalidDatabaseIdError, match="32자리"):
        ne.export_items_to_notion("secret", bad, [item("신쿠")])
    assert called == []


def test_database_id_accepts_the_hyphenated_form(notion):
    dashed = "-".join((GOODS[:8], GOODS[8:12], GOODS[12:16], GOODS[16:20], GOODS[20:]))
    assert len(ne.export_items_to_notion("secret", f" {dashed} ", [item("신쿠")])["exported"]) == 1


def test_bookmark_needs_a_real_web_address(notion):
    links = ["https://example.com/a", "http://example.com/b", "httpfoo", ""]
    ne.export_items_to_notion("secret", GOODS, [item(f"새것{i}", reference_url=u) for i, u in enumerate(links)])
    marks = [[b["bookmark"]["url"] for b in p.get("children", []) if b["type"] == "bookmark"] for p in notion.created]
    assert marks == [[links[0]], [links[1]], [], []]


def test_export_endpoint(client, scene, notion):
    a, b = (i["id"] for i in scene["items"])
    for item_id, name in ((a, "카푸 치노"), (b, "신쿠")):
        fields = {"character_name": name, "item_type": "넨도로이드", "status_state": "confirmed"}
        assert client.patch(f"/api/items/{item_id}", json=fields).status_code == 200
    body = {"notion_token": "secret", "database_id": GOODS}
    result = client.post("/api/export/notion", json=body).json()
    assert [e["item_id"] for e in result["exported"]] == [b]
    assert [s["item_id"] for s in result["skipped"]] == [a]
    pages = {i["id"]: i["notion_page_id"] for i in db.list_items()}
    assert pages == {a: None, b: "new-1"}  # 보류한 항목은 내보낸 것으로 적지 않는다

    notion.fail[f"/databases/{GOODS}"] = Reply(401, {})
    res = client.post("/api/export/notion", json=body)
    assert res.status_code == 502 and res.json()["detail"] == "Notion 토큰이 올바르지 않습니다."

    res = client.post("/api/export/notion", json={**body, "database_id": "../users"})
    assert res.status_code == 400 and "32자리" in res.json()["detail"]
