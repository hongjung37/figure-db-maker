"""SQLite database initialization and CRUD helpers."""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator

from .config import DB_PATH


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS scenes (
                id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                shelf_location REAL,
                image_path TEXT NOT NULL,
                width INTEGER NOT NULL,
                height INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS items (
                id TEXT PRIMARY KEY,
                scene_id TEXT NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
                box_x1 INTEGER NOT NULL,
                box_y1 INTEGER NOT NULL,
                box_x2 INTEGER NOT NULL,
                box_y2 INTEGER NOT NULL,
                detect_score REAL NOT NULL DEFAULT 1.0,
                detect_label TEXT NOT NULL DEFAULT 'figure',
                status_state TEXT NOT NULL DEFAULT 'detected',
                raw_crop_path TEXT NOT NULL,
                white_crop_path TEXT,
                candidates_json TEXT NOT NULL DEFAULT '[]',
                character_name TEXT NOT NULL DEFAULT '',
                product_title TEXT NOT NULL DEFAULT '',
                major_category TEXT NOT NULL DEFAULT '피규어',
                item_type TEXT NOT NULL DEFAULT '기타',
                genre TEXT NOT NULL DEFAULT '애니',
                series_name TEXT NOT NULL DEFAULT '',
                collection_status TEXT NOT NULL DEFAULT '보유',
                selection_flag TEXT NOT NULL DEFAULT '필요',
                purchase_year TEXT NOT NULL DEFAULT '',
                purchase_price REAL,
                shelf_location REAL,
                reference_url TEXT NOT NULL DEFAULT '',
                thumbnail_url TEXT NOT NULL DEFAULT '',
                notion_page_id TEXT,
                updated_at TEXT NOT NULL
            );
            """
        )


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(DB_PATH, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def _to_media_url(rel_path: str | None) -> str | None:
    if not rel_path:
        return None
    clean = rel_path.replace("\\", "/").lstrip("/")
    return f"/media/{clean}"


def row_to_item_dict(row: sqlite3.Row) -> dict[str, Any]:
    candidates = json.loads(row["candidates_json"] or "[]")
    return {
        "id": row["id"],
        "scene_id": row["scene_id"],
        "box": [row["box_x1"], row["box_y1"], row["box_x2"], row["box_y2"]],
        "detect_score": row["detect_score"],
        "detect_label": row["detect_label"],
        "status_state": row["status_state"],
        "raw_crop_url": _to_media_url(row["raw_crop_path"]) or "",
        "white_crop_url": _to_media_url(row["white_crop_path"]),
        "candidates": candidates,
        "character_name": row["character_name"],
        "product_title": row["product_title"],
        "major_category": row["major_category"],
        "item_type": row["item_type"],
        "genre": row["genre"],
        "series_name": row["series_name"],
        "collection_status": row["collection_status"],
        "selection_flag": row["selection_flag"],
        "purchase_year": row["purchase_year"],
        "purchase_price": row["purchase_price"],
        "shelf_location": row["shelf_location"],
        "reference_url": row["reference_url"],
        "thumbnail_url": row["thumbnail_url"],
        "notion_page_id": row["notion_page_id"],
        "updated_at": row["updated_at"],
    }


def row_to_scene_dict(row: sqlite3.Row, items: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "filename": row["filename"],
        "shelf_location": row["shelf_location"],
        "image_url": _to_media_url(row["image_path"]) or "",
        "width": row["width"],
        "height": row["height"],
        "created_at": row["created_at"],
        "items": items,
    }


def insert_scene(
    scene_id: str,
    filename: str,
    shelf_location: float | None,
    image_path: str,
    width: int,
    height: int,
) -> None:
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO scenes (id, filename, shelf_location, image_path, width, height, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (scene_id, filename, shelf_location, image_path, width, height, utc_now_iso()),
        )


def insert_item(
    item_id: str,
    scene_id: str,
    box: list[int],
    detect_score: float,
    detect_label: str,
    raw_crop_path: str,
    white_crop_path: str | None,
    shelf_location: float | None,
) -> dict[str, Any]:
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO items (
                id, scene_id, box_x1, box_y1, box_x2, box_y2,
                detect_score, detect_label, status_state,
                raw_crop_path, white_crop_path, shelf_location, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'detected', ?, ?, ?, ?)
            """,
            (
                item_id,
                scene_id,
                box[0],
                box[1],
                box[2],
                box[3],
                detect_score,
                detect_label,
                raw_crop_path,
                white_crop_path,
                shelf_location,
                now,
            ),
        )
        row = conn.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
    assert row is not None
    return row_to_item_dict(row)


def list_scenes() -> list[dict[str, Any]]:
    with get_conn() as conn:
        scene_rows = conn.execute(
            "SELECT * FROM scenes ORDER BY created_at DESC"
        ).fetchall()
        item_rows = conn.execute(
            "SELECT * FROM items ORDER BY box_y1 / 250, box_x1"
        ).fetchall()

    by_scene: dict[str, list[dict[str, Any]]] = {}
    for ir in item_rows:
        by_scene.setdefault(ir["scene_id"], []).append(row_to_item_dict(ir))

    return [row_to_scene_dict(sr, by_scene.get(sr["id"], [])) for sr in scene_rows]


def get_scene(scene_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        sr = conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone()
        if not sr:
            return None
        irs = conn.execute(
            "SELECT * FROM items WHERE scene_id = ? ORDER BY box_y1 / 250, box_x1",
            (scene_id,),
        ).fetchall()
    return row_to_scene_dict(sr, [row_to_item_dict(r) for r in irs])


def get_scene_row(scene_id: str) -> sqlite3.Row | None:
    with get_conn() as conn:
        return conn.execute("SELECT * FROM scenes WHERE id = ?", (scene_id,)).fetchone()


def get_item_row(item_id: str) -> sqlite3.Row | None:
    with get_conn() as conn:
        return conn.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()


def count_confirmed_items(scene_id: str) -> int:
    with get_conn() as conn:
        return conn.execute(
            "SELECT COUNT(*) FROM items WHERE scene_id = ? AND status_state = 'confirmed'",
            (scene_id,),
        ).fetchone()[0]


def list_items(status_state: str | None = None) -> list[dict[str, Any]]:
    with get_conn() as conn:
        if status_state:
            rows = conn.execute(
                "SELECT * FROM items WHERE status_state = ? ORDER BY updated_at DESC",
                (status_state,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM items ORDER BY updated_at DESC"
            ).fetchall()
    return [row_to_item_dict(r) for r in rows]


def update_item_box(
    item_id: str,
    box: list[int],
    raw_crop_path: str,
    white_crop_path: str | None,
) -> dict[str, Any] | None:
    now = utc_now_iso()
    with get_conn() as conn:
        conn.execute(
            """
            UPDATE items
            SET box_x1 = ?, box_y1 = ?, box_x2 = ?, box_y2 = ?,
                raw_crop_path = ?, white_crop_path = ?, updated_at = ?
            WHERE id = ?
            """,
            (box[0], box[1], box[2], box[3], raw_crop_path, white_crop_path, now, item_id),
        )
        row = conn.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
    return row_to_item_dict(row) if row else None


def set_white_crop_path(item_id: str, white_crop_path: str, raw_crop_path: str) -> bool:
    """raw_crop_path로 만든 누끼를 적는다. 그 사이 영역을 다시 잡았거나 박스를 지웠으면 적지 않고 False."""
    with get_conn() as conn:
        cur = conn.execute(
            "UPDATE items SET white_crop_path = ? WHERE id = ? AND raw_crop_path = ?",
            (white_crop_path, item_id, raw_crop_path),
        )
        return cur.rowcount > 0


def candidate_provider(candidate: dict[str, Any]) -> str:
    """후보를 낸 검색기. provider 칸이 없던 예전 후보는 내용으로 짐작한다."""
    if candidate.get("provider"):
        return str(candidate["provider"])
    if candidate.get("source_domain") == "gemini" or candidate.get("character_ko") or candidate.get("series_ko"):
        return "gemini"
    return "serpapi"


def merge_candidates(
    existing: list[dict[str, Any]],
    new: list[dict[str, Any]],
    provider: str,
) -> list[dict[str, Any]]:
    """같은 검색기의 예전 후보만 새 결과로 바꾸고, 다른 검색기의 후보는 남긴다."""
    fresh = [{**c, "provider": provider} for c in new]
    kept = [
        {**c, "provider": candidate_provider(c)}
        for c in existing
        if candidate_provider(c) != provider
    ]
    return fresh + kept


def save_item_candidates(
    item_id: str,
    candidates: list[dict[str, Any]],
    provider: str,
) -> dict[str, Any] | None:
    now = utc_now_iso()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
        if not row:
            return None
        merged = merge_candidates(json.loads(row["candidates_json"] or "[]"), candidates, provider)
        # 확정한 것은 그대로 두고, 후보가 하나도 없으면 아직 식별 전으로 둔다
        if row["status_state"] == "confirmed":
            next_state = "confirmed"
        else:
            next_state = "identified" if merged else "detected"
        conn.execute(
            """
            UPDATE items
            SET candidates_json = ?, status_state = ?, updated_at = ?
            WHERE id = ?
            """,
            (json.dumps(merged, ensure_ascii=False), next_state, now, item_id),
        )
        updated = conn.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
    return row_to_item_dict(updated) if updated else None


def update_item_fields(item_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
    allowed = {
        "status_state",
        "character_name",
        "product_title",
        "major_category",
        "item_type",
        "genre",
        "series_name",
        "collection_status",
        "selection_flag",
        "purchase_year",
        "purchase_price",
        "shelf_location",
        "reference_url",
        "thumbnail_url",
        "notion_page_id",
    }
    filtered = {k: v for k, v in updates.items() if k in allowed}
    if not filtered:
        row = get_item_row(item_id)
        return row_to_item_dict(row) if row else None

    filtered["updated_at"] = utc_now_iso()
    assignments = ", ".join(f"{k} = ?" for k in filtered)
    values = list(filtered.values()) + [item_id]

    with get_conn() as conn:
        conn.execute(f"UPDATE items SET {assignments} WHERE id = ?", values)
        row = conn.execute("SELECT * FROM items WHERE id = ?", (item_id,)).fetchone()
    return row_to_item_dict(row) if row else None


def delete_item(item_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM items WHERE id = ?", (item_id,))
        return cur.rowcount > 0


def delete_scene(scene_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM scenes WHERE id = ?", (scene_id,))
        return cur.rowcount > 0
