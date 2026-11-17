"""Notion REST API Exporter matching user GOODS LIST & ANIME relation schema."""

from __future__ import annotations

import re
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


def _fetch_relation_index(token: str, rel_db_id: str) -> list[tuple[str, str]]:
    """Return [(normalized_title, page_id), ...] from a related Notion database."""
    pages: list[tuple[str, str]] = []
    cursor: str | None = None
    while True:
        body: dict[str, Any] = {"page_size": 100}
        if cursor:
            body["start_cursor"] = cursor
        resp = requests.post(
            f"{NOTION_API_BASE}/databases/{rel_db_id}/query",
            headers=_headers(token),
            json=body,
            timeout=20,
        )
        if not resp.ok:
            break
        data = resp.json()
        for page in data.get("results", []):
            title = _extract_page_title(page)
            if title:
                pages.append((_norm_title(title), page["id"]))
        if not data.get("has_more"):
            break
        cursor = data.get("next_cursor")
    return pages


def _match_relation_id(series_name: str, index: list[tuple[str, str]]) -> str | None:
    target = _norm_title(series_name)
    if not target:
        return None
    for norm, pid in index:
        if norm == target:
            return pid
    for norm, pid in index:
        if len(norm) >= 2 and (norm in target or target in norm):
            return pid
    return None


def export_items_to_notion(
    token: str,
    database_id: str,
    items: list[dict[str, Any]],
) -> dict[str, list[dict[str, Any]]]:
    """Create Notion DB pages mapped dynamically to target database properties."""
    clean_db_id = database_id.strip().replace("-", "")
    db_resp = requests.get(
        f"{NOTION_API_BASE}/databases/{clean_db_id}",
        headers=_headers(token),
        timeout=20,
    )
    db_resp.raise_for_status()
    db_schema = db_resp.json().get("properties", {})

    # Locate title property name (supports '유형', 'Name', etc.)
    title_prop_name = next(
        (name for name, p in db_schema.items() if p.get("type") == "title"),
        "유형",
    )

    # Preload related database (e.g. '관련 작품' -> ANIME DB) if present
    relation_indexes: dict[str, list[tuple[str, str]]] = {}
    for prop_name, prop_meta in db_schema.items():
        if prop_meta.get("type") == "relation":
            rel_db_id = (prop_meta.get("relation") or {}).get("database_id")
            if rel_db_id:
                relation_indexes[prop_name] = _fetch_relation_index(token, rel_db_id)

    exported: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []

    for item in items:
        try:
            props: dict[str, Any] = {}
            title_text = (
                item.get("character_name") or item.get("product_title") or "미분류 피규어"
            ).strip()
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
            if series_name and "관련 작품" in relation_indexes:
                matched_id = _match_relation_id(series_name, relation_indexes["관련 작품"])
                if matched_id:
                    props["관련 작품"] = {"relation": [{"id": matched_id}]}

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
            if item.get("reference_url", "").startswith("http"):
                children.append(
                    {
                        "object": "block",
                        "type": "bookmark",
                        "bookmark": {"url": item["reference_url"]},
                    }
                )

            payload: dict[str, Any] = {
                "parent": {"database_id": clean_db_id},
                "properties": props,
            }
            if children:
                payload["children"] = children

            create_resp = requests.post(
                f"{NOTION_API_BASE}/pages",
                headers=_headers(token),
                json=payload,
                timeout=20,
            )
            create_resp.raise_for_status()
            page_data = create_resp.json()
            exported.append(
                {
                    "item_id": item["id"],
                    "notion_page_id": page_data["id"],
                    "notion_url": page_data.get("url", ""),
                }
            )
        except Exception as exc:
            errors.append({"item_id": item["id"], "error": str(exc)})

    return {"exported": exported, "skipped": skipped, "errors": errors}
