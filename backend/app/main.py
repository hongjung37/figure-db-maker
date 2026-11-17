"""FastAPI application entrypoint for Figure-DB MVP."""

from __future__ import annotations

import csv
import io
import json
import shutil
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles

from . import db
from .config import MEDIA_DIR, get_env_settings
from .schemas import (
    BatchSearchRequest,
    BoxPayload,
    FigureItemOut,
    ItemUpdatePayload,
    NotionExportRequest,
    NotionExportResult,
    SceneOut,
    SearchRequest,
    SettingsStatusOut,
)
from .services.notion_export import export_items_to_notion
from .services.search import (
    GeminiGroundingProvider,
    SerpApiLensProvider,
    infer_major_category,
)
from .services.vision import crop_raw_only, detect_boxes, generate_white_matting, load_oriented_rgb

app = FastAPI(title="Figure-DB MVP API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/media", StaticFiles(directory=str(MEDIA_DIR)), name="media")


@app.on_event("startup")
def on_startup() -> None:
    db.init_db()


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/settings/status", response_model=SettingsStatusOut)
def settings_status() -> SettingsStatusOut:
    env = get_env_settings()
    return SettingsStatusOut(
        gemini_configured=bool(env["gemini_api_key"]),
        serpapi_configured=bool(env["serpapi_api_key"]),
        notion_configured=bool(env["notion_token"]),
        notion_database_id_configured=bool(env["notion_database_id"]),
    )


@app.get("/api/scenes", response_model=list[SceneOut])
def get_scenes() -> list[dict]:
    return db.list_scenes()


@app.get("/api/scenes/{scene_id}", response_model=SceneOut)
def get_scene(scene_id: str) -> dict:
    scene = db.get_scene(scene_id)
    if not scene:
        raise HTTPException(status_code=404, detail="Scene not found")
    return scene


@app.post("/api/scenes", response_model=SceneOut)
async def upload_and_detect_scene(
    file: UploadFile = File(...),
    shelf_location: float | None = Form(default=None),
    box_threshold: float = Form(default=0.28),
) -> dict:
    scene_id = uuid.uuid4().hex[:10]
    scene_dir = MEDIA_DIR / scene_id
    scene_dir.mkdir(parents=True, exist_ok=True)

    ext = Path(file.filename or "upload.jpg").suffix.lower() or ".jpg"
    upload_tmp = scene_dir / f"upload_tmp{ext}"
    upload_tmp.write_bytes(await file.read())

    oriented = load_oriented_rgb(upload_tmp)
    upload_tmp.unlink(missing_ok=True)

    scene_rel = f"{scene_id}/original.jpg"
    oriented.save(MEDIA_DIR / scene_rel, format="JPEG", quality=95)
    width, height = oriented.size

    db.insert_scene(
        scene_id=scene_id,
        filename=file.filename or "shelf.jpg",
        shelf_location=shelf_location,
        image_path=scene_rel,
        width=width,
        height=height,
    )

    detections = detect_boxes(oriented, box_threshold=box_threshold)
    for box, score, label in detections:
        item_id = uuid.uuid4().hex[:10]
        raw_rel = f"{scene_id}/raw/{item_id}.jpg"
        crop_raw_only(oriented, box, MEDIA_DIR / raw_rel)
        db.insert_item(
            item_id=item_id,
            scene_id=scene_id,
            box=box,
            detect_score=round(score, 4),
            detect_label=label,
            raw_crop_path=raw_rel,
            white_crop_path=None,
            shelf_location=shelf_location,
        )

    scene = db.get_scene(scene_id)
    assert scene is not None
    return scene


@app.delete("/api/scenes/{scene_id}")
def remove_scene(scene_id: str) -> dict[str, bool]:
    deleted = db.delete_scene(scene_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Scene not found")
    shutil.rmtree(MEDIA_DIR / scene_id, ignore_errors=True)
    return {"deleted": True}


@app.post("/api/scenes/{scene_id}/items", response_model=FigureItemOut)
def add_manual_box(scene_id: str, payload: BoxPayload) -> dict:
    sr = db.get_scene_row(scene_id)
    if not sr:
        raise HTTPException(status_code=404, detail="Scene not found")

    image = load_oriented_rgb(MEDIA_DIR / sr["image_path"])
    item_id = uuid.uuid4().hex[:10]
    raw_rel = f"{scene_id}/raw/{item_id}.jpg"
    crop_raw_only(image, payload.box, MEDIA_DIR / raw_rel)

    return db.insert_item(
        item_id=item_id,
        scene_id=scene_id,
        box=payload.box,
        detect_score=1.0,
        detect_label=payload.label,
        raw_crop_path=raw_rel,
        white_crop_path=None,
        shelf_location=sr["shelf_location"],
    )


@app.patch("/api/items/{item_id}/box", response_model=FigureItemOut)
def recrop_item_box(item_id: str, payload: BoxPayload) -> dict:
    ir = db.get_item_row(item_id)
    if not ir:
        raise HTTPException(status_code=404, detail="Item not found")
    sr = db.get_scene_row(ir["scene_id"])
    if not sr:
        raise HTTPException(status_code=404, detail="Parent scene not found")

    image = load_oriented_rgb(MEDIA_DIR / sr["image_path"])
    raw_rel = ir["raw_crop_path"]
    crop_raw_only(image, payload.box, MEDIA_DIR / raw_rel)
    if ir["white_crop_path"]:
        (MEDIA_DIR / ir["white_crop_path"]).unlink(missing_ok=True)

    updated = db.update_item_box(item_id, payload.box, raw_rel, None)
    assert updated is not None
    return updated


def _build_provider(provider_name: str):
    env = get_env_settings()
    if provider_name == "gemini":
        if not env["gemini_api_key"]:
            raise HTTPException(
                status_code=400, detail="GEMINI_API_KEY가 .env에 설정되어 있지 않습니다."
            )
        return GeminiGroundingProvider(env["gemini_api_key"])
    if provider_name == "serpapi":
        if not env["serpapi_api_key"]:
            raise HTTPException(
                status_code=400, detail="SERPAPI_API_KEY가 .env에 설정되어 있지 않습니다."
            )
        return SerpApiLensProvider(env["serpapi_api_key"])
    raise HTTPException(status_code=400, detail=f"Unknown provider: {provider_name}")


def _resolve_item_image_path(item_row, variant: str) -> Path:
    if variant == "white":
        white_rel = item_row["white_crop_path"] or f"{item_row['scene_id']}/white/{item_row['id']}.jpg"
        white_abs = MEDIA_DIR / white_rel
        if not white_abs.exists():
            generate_white_matting(MEDIA_DIR / item_row["raw_crop_path"], white_abs)
            box = [item_row["box_x1"], item_row["box_y1"], item_row["box_x2"], item_row["box_y2"]]
            db.update_item_box(item_row["id"], box, item_row["raw_crop_path"], white_rel)
        return white_abs
    return MEDIA_DIR / item_row["raw_crop_path"]


def _search_single_item(item_row, provider, variant: str, top_k: int) -> dict:
    img_path = _resolve_item_image_path(item_row, variant)
    candidates = provider.search(img_path, top_k=top_k)
    updated = db.save_item_candidates(item_row["id"], candidates)
    assert updated is not None
    return updated


@app.post("/api/items/{item_id}/search", response_model=FigureItemOut)
def search_item(item_id: str, payload: SearchRequest) -> dict:
    ir = db.get_item_row(item_id)
    if not ir:
        raise HTTPException(status_code=404, detail="Item not found")
    provider = _build_provider(payload.provider)
    try:
        return _search_single_item(ir, provider, payload.variant, payload.top_k)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Search failed: {exc}") from exc


@app.post("/api/scenes/{scene_id}/search-batch", response_model=list[FigureItemOut])
def search_scene_batch(scene_id: str, payload: BatchSearchRequest) -> list[dict]:
    scene = db.get_scene(scene_id)
    if not scene:
        raise HTTPException(status_code=404, detail="Scene not found")
    # Validate API key early before spawning workers
    _build_provider(payload.provider)

    target_ids = set(payload.item_ids) if payload.item_ids else None
    tasks: list[tuple[str, Path]] = []
    for item in scene["items"]:
        if target_ids is not None and item["id"] not in target_ids:
            continue
        ir = db.get_item_row(item["id"])
        if ir is not None:
            tasks.append((item["id"], _resolve_item_image_path(ir, payload.variant)))

    if not tasks:
        return []

    def _run_one(item_id: str, img_path: Path) -> tuple[str, list[dict] | None, str | None]:
        prov = _build_provider(payload.provider)
        try:
            return item_id, prov.search(img_path, top_k=payload.top_k), None
        except Exception as exc:
            return item_id, None, str(exc)

    max_workers = min(6, len(tasks))
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        outcomes = list(pool.map(lambda t: _run_one(t[0], t[1]), tasks))

    results: list[dict] = []
    errors: list[str] = []
    for item_id, candidates, err in outcomes:
        if candidates is not None:
            updated = db.save_item_candidates(item_id, candidates)
            if updated is not None:
                results.append(updated)
        else:
            errors.append(f"{item_id}: {err}")
            existing = db.get_item_row(item_id)
            if existing is not None:
                results.append(db.row_to_item_dict(existing))

    if errors and len(errors) == len(tasks):
        raise HTTPException(status_code=502, detail=f"Batch search failed: {errors[0]}")

    return results


@app.get("/api/items", response_model=list[FigureItemOut])
def get_items(status_state: str | None = None) -> list[dict]:
    return db.list_items(status_state=status_state)


@app.patch("/api/items/{item_id}", response_model=FigureItemOut)
def update_item(item_id: str, payload: ItemUpdatePayload) -> dict:
    updates = payload.model_dump(exclude_none=True)
    if "item_type" in updates and "major_category" not in updates:
        updates["major_category"] = infer_major_category(updates["item_type"])
    updated = db.update_item_fields(item_id, updates)
    if not updated:
        raise HTTPException(status_code=404, detail="Item not found")
    return updated


@app.delete("/api/items/{item_id}")
def remove_item(item_id: str) -> dict[str, bool]:
    if not db.delete_item(item_id):
        raise HTTPException(status_code=404, detail="Item not found")
    return {"deleted": True}


@app.get("/api/export/json")
def export_json(status_state: str | None = "confirmed") -> Response:
    items = db.list_items(status_state=status_state)
    content = json.dumps(items, ensure_ascii=False, indent=2)
    return Response(
        content=content,
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="figure-collection.json"'},
    )


@app.get("/api/export/csv")
def export_csv(status_state: str | None = "confirmed") -> Response:
    items = db.list_items(status_state=status_state)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "유형",
            "대분류",
            "종류",
            "장르",
            "관련 작품",
            "상태",
            "선택",
            "구매연도",
            "산 가격",
            "위치",
            "제품명",
            "참고 링크",
            "썸네일",
        ]
    )
    for it in items:
        writer.writerow(
            [
                it["character_name"],
                it["major_category"],
                it["item_type"],
                it["genre"],
                it["series_name"],
                it["collection_status"],
                it["selection_flag"],
                it["purchase_year"],
                it["purchase_price"] if it["purchase_price"] is not None else "",
                it["shelf_location"] if it["shelf_location"] is not None else "",
                it["product_title"],
                it["reference_url"],
                it["thumbnail_url"],
            ]
        )
    # UTF-8 BOM for clean Excel opening on Windows
    csv_bytes = ("\ufeff" + buf.getvalue()).encode("utf-8")
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="figure-collection.csv"'},
    )


@app.post("/api/export/notion", response_model=NotionExportResult)
def export_notion(payload: NotionExportRequest) -> NotionExportResult:
    env = get_env_settings()
    token = (payload.notion_token or env["notion_token"]).strip()
    database_id = (payload.database_id or env["notion_database_id"]).strip()
    if not token or not database_id:
        raise HTTPException(
            status_code=400,
            detail="NOTION_TOKEN과 NOTION_DATABASE_ID를 설정하거나 요청에 입력하세요.",
        )

    all_items = db.list_items()
    selected_ids = set(payload.item_ids) if payload.item_ids else None
    to_export: list[dict] = []
    skipped: list[dict] = []

    for it in all_items:
        if selected_ids is not None and it["id"] not in selected_ids:
            continue
        if selected_ids is None and it["status_state"] != "confirmed":
            continue
        if it.get("notion_page_id") and not payload.include_already_exported:
            skipped.append({"item_id": it["id"], "reason": "already_exported"})
            continue
        to_export.append(it)

    result = export_items_to_notion(token, database_id, to_export)
    for exp in result["exported"]:
        db.update_item_fields(exp["item_id"], {"notion_page_id": exp["notion_page_id"]})

    return NotionExportResult(
        exported=result["exported"],
        skipped=skipped + result["skipped"],
        errors=result["errors"],
    )
