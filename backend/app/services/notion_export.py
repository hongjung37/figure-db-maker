"""Notion REST API Exporter matching user GOODS LIST & ANIME relation schema."""

from __future__ import annotations

import re
import time
from typing import Any

import requests

NOTION_API_BASE = "https://api.notion.com/v1"
NOTION_VERSION = "2022-06-28"


def _headers(token: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {token}",
        "Notion-Version": NOTION_VERSION,
        "Content-Type": "application/json",
    }


def _norm_title(text: str) -> str:
    return re.sub(r"[\s\-_:;!?.,·~'\"()\[\]/]+", "", text.lower())


def _extract_page_title(page: dict[str, Any]) -> str:
    for prop in (page.get("properties") or {}).values():
        if prop.get("type") == "title":
            return "".join(t.get("plain_text", "") for t in prop.get("title", []))
    return ""


class NotionError(RuntimeError):
    """Notion이 요청을 받아들이지 않았다. 메시지는 화면에 그대로 보여 줄 수 있다."""

    def __init__(self, message: str, status: int = 0):
        super().__init__(message)
        self.status = status


class InvalidDatabaseIdError(NotionError):
    """데이터베이스 ID의 모양이 틀렸다. Notion을 부르기 전에 알린다."""


def _clean_database_id(raw: str) -> str:
    """하이픈을 뺀 32자리 ID. 요청 주소에 그대로 들어가므로 `../` 같은 다른 글자는 받지 않는다."""
    db_id = raw.strip().replace("-", "")
    if not re.fullmatch(r"[0-9a-fA-F]{32}", db_id):
        raise InvalidDatabaseIdError(
            "Notion 데이터베이스 ID가 올바르지 않습니다. 데이터베이스 주소에 있는 32자리 영문·숫자만 넣어 주세요."
        )
    return db_id


def _call(method: str, path: str, token: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
    """Notion을 부른다. 속도 제한(429)이면 알려 준 만큼 쉬고 다시 보낸다."""
    for attempt in range(4):
        try:
            resp = requests.request(
                method, f"{NOTION_API_BASE}{path}", headers=_headers(token), json=body, timeout=20
            )
        except requests.RequestException as exc:
            raise NotionError("Notion에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.") from exc
        if resp.status_code != 429 or attempt == 3:
            break
        try:
            wait = float(resp.headers.get("Retry-After", 1))
        except ValueError:
            wait = 1.0
        time.sleep(min(max(wait, 0.5), 30))
    if resp.ok:
        return resp.json()
    if resp.status_code == 401:
        raise NotionError("Notion 토큰이 올바르지 않습니다.", 401)
    if resp.status_code == 404:
        raise NotionError(
            "Notion 데이터베이스를 찾지 못했습니다. ID가 맞는지, 데이터베이스의 연결 메뉴에 통합을 추가했는지 확인해 주세요.",
            404,
        )
    try:
        detail = str(resp.json().get("message") or "")
    except ValueError:
        detail = ""
    raise NotionError(f"Notion이 요청을 거절했습니다({resp.status_code}). {detail}".strip(), resp.status_code)


def _query_all(token: str, db_id: str) -> list[dict[str, Any]]:
    pages: list[dict[str, Any]] = []
    body: dict[str, Any] = {"page_size": 100}
    while True:
        data = _call("POST", f"/databases/{db_id}/query", token, body)
        pages.extend(data.get("results", []))
        if not data.get("has_more"):
            return pages
        body["start_cursor"] = data.get("next_cursor")


# ANIME DB는 본편 아래에 시즌을 하위 항목으로 둔다. 제목이 같은 시즌이 있어 상위 항목이 없는 쪽을 고른다
PARENT_PROPS = ("상위 항목", "Parent item")


def _relation_index(pages: list[dict[str, Any]]) -> dict[str, list[tuple[str, bool]]]:
    """다듬은 제목 -> [(페이지 id, 하위 항목인지)]"""
    index: dict[str, list[tuple[str, bool]]] = {}
    for page in pages:
        title = _norm_title(_extract_page_title(page))
        if title:
            props = page.get("properties") or {}
            child = any((props.get(name) or {}).get("relation") for name in PARENT_PROPS)
            index.setdefault(title, []).append((page["id"], child))
    return index


def _match_relation_id(series_name: str, index: dict[str, list[tuple[str, bool]]]) -> str | None:
    """제목이 같은 작품 하나를 찾는다. 일부만 같거나 여럿이라 못 정하면 잇지 않는다."""
    found = index.get(_norm_title(series_name), [])
    found = [f for f in found if not f[1]] or found
    return found[0][0] if len(found) == 1 else None


def _existing_rows(pages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    rows = []
    for page in pages:
        props = page.get("properties") or {}
        title = _extract_page_title(page)
        rows.append(
            {
                "title": title,
                "norm": _norm_title(title),
                "type": ((props.get("종류") or {}).get("select") or {}).get("name") or "",
                "characters": [
                    _norm_title(o.get("name", ""))
                    for o in (props.get("캐릭터") or {}).get("multi_select") or []
                ],
                "url": page.get("url", ""),
            }
        )
    return rows


def _find_similar(title: str, item_type: str, rows: list[dict[str, Any]]) -> dict[str, Any] | None:
    """같은 피규어일 수 있는 행을 찾는다. 종류가 다르면 다른 물건으로 본다."""
    mine = _norm_title(title)
    if not mine:
        return None
    same_type = [r for r in rows if not item_type or not r["type"] or r["type"] == item_type]
    for row in same_type:
        if row["norm"] == mine:
            return row
    for row in same_type:
        names = [n for n in (row["norm"], *row["characters"]) if len(n) >= 2]
        if any(n in mine for n in names) or (len(mine) >= 2 and mine in row["norm"]):
            return row
    return None


def export_items_to_notion(
    token: str,
    database_id: str,
    items: list[dict[str, Any]],
    include_similar: bool = False,
) -> dict[str, list[Any]]:
    """Create Notion DB pages mapped dynamically to target database properties.

    이미 비슷한 행이 있으면 만들지 않고 skipped에 그 행의 주소를 담는다.
    전체가 실패하면(토큰, 권한, 연결) NotionError를 던진다.
    """
    clean_db_id = _clean_database_id(database_id)
    db_schema = _call("GET", f"/databases/{clean_db_id}", token).get("properties", {})

    # Locate title property name (supports '유형', 'Name', etc.)
    title_prop_name = next(
        (name for name, p in db_schema.items() if p.get("type") == "title"),
        "유형",
    )

    # Preload related database (e.g. '관련 작품' -> ANIME DB) if present
    warnings: list[str] = []
    relation_index: dict[str, list[tuple[str, bool]]] | None = None
    rel_db_id = ((db_schema.get("관련 작품") or {}).get("relation") or {}).get("database_id")
    if rel_db_id and items:
        try:
            relation_index = _relation_index(_query_all(token, rel_db_id))
        except NotionError:
            pass
    if relation_index is None and any(i.get("series_name") for i in items):
        warnings.append("관련 작품 데이터베이스를 읽지 못해 작품을 연결하지 않았습니다. 그 데이터베이스에도 통합을 추가해 주세요.")

    # 여기서 실패하면 중복을 가릴 수 없으므로 아무것도 만들지 않는다
    existing = _existing_rows(_query_all(token, clean_db_id)) if items and not include_similar else []

    exported: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    unlinked: list[str] = []

    for item in items:
        try:
            props: dict[str, Any] = {}
            title_text = (
                item.get("character_name") or item.get("product_title") or "미분류 피규어"
            ).strip()
            # 전에 내보낸 항목을 다시 만들겠다고 고른 경우에는 비슷한 행이 있는 것이 당연하다
            if not item.get("notion_page_id"):
                similar = _find_similar(title_text, (item.get("item_type") or "").strip(), existing)
                if similar:
                    skipped.append(
                        {
                            "item_id": item["id"],
                            "reason": "similar_exists",
                            "title": title_text,
                            "notion_title": similar["title"],
                            "notion_url": similar["url"],
                        }
                    )
                    continue
            props[title_prop_name] = {
                "title": [{"type": "text", "text": {"content": title_text[:200]}}]
            }

            select_mappings = {
                "대분류": item.get("major_category"),
                "종류": item.get("item_type"),
                "장르": item.get("genre"),
                "상태": item.get("collection_status"),
                "선택": item.get("selection_flag"),
                "구매연도": item.get("purchase_year"),
            }
            for col_name, val in select_mappings.items():
                if val and col_name in db_schema and db_schema[col_name].get("type") == "select":
                    props[col_name] = {"select": {"name": str(val).strip()}}

            if (
                item.get("purchase_price") is not None
                and "산 가격" in db_schema
                and db_schema["산 가격"].get("type") == "number"
            ):
                props["산 가격"] = {"number": float(item["purchase_price"])}

            if (
                item.get("shelf_location") is not None
                and "위치" in db_schema
                and db_schema["위치"].get("type") == "number"
            ):
                props["위치"] = {"number": float(item["shelf_location"])}

            series_name = (item.get("series_name") or "").strip()
            if series_name and relation_index is not None:
                matched_id = _match_relation_id(series_name, relation_index)
                if matched_id:
                    props["관련 작품"] = {"relation": [{"id": matched_id}]}
                elif series_name not in unlinked:
                    unlinked.append(series_name)

            thumb_url = (item.get("thumbnail_url") or "").strip()
            if (
                thumb_url.startswith("https://")
                and "파일과 미디어" in db_schema
                and db_schema["파일과 미디어"].get("type") == "files"
            ):
                props["파일과 미디어"] = {
                    "files": [
                        {
                            "name": f"{title_text[:40]}.jpg",
                            "type": "external",
                            "external": {"url": thumb_url},
                        }
                    ]
                }

            children: list[dict[str, Any]] = []
            details_lines = []
            if item.get("product_title"):
                details_lines.append(f"제품명: {item['product_title']}")
            if series_name:
                details_lines.append(f"작품명: {series_name}")
            if item.get("reference_url"):
                details_lines.append(f"참고 링크: {item['reference_url']}")

            if details_lines:
                children.append(
                    {
                        "object": "block",
                        "type": "paragraph",
                        "paragraph": {
                            "rich_text": [
                                {
                                    "type": "text",
                                    "text": {"content": "\n".join(details_lines)},
                                }
                            ]
                        },
                    }
                )
            reference_url = (item.get("reference_url") or "").strip()
            if reference_url.startswith(("http://", "https://")):
                children.append(
                    {
                        "object": "block",
                        "type": "bookmark",
                        "bookmark": {"url": reference_url},
                    }
                )

            payload: dict[str, Any] = {
                "parent": {"database_id": clean_db_id},
                "properties": props,
            }
            if children:
                payload["children"] = children

            page_data = _call("POST", "/pages", token, payload)
            exported.append(
                {
                    "item_id": item["id"],
                    "notion_page_id": page_data["id"],
                    "notion_url": page_data.get("url", ""),
                }
            )
        except Exception as exc:
            errors.append({"item_id": item["id"], "error": str(exc)})

    if unlinked:
        warnings.append("같은 제목을 하나로 정하지 못해 관련 작품을 비워 둔 작품: " + ", ".join(unlinked))
    return {"exported": exported, "skipped": skipped, "errors": errors, "warnings": warnings}
