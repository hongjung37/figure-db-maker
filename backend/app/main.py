"""FastAPI application entrypoint for Figure-DB.

두 가지 역할을 한다.
- 저장 없는 AI API: /api/detect, /api/matting, /api/identify, /api/capabilities
  (Figure-DB v2 같은 다른 프로그램이 부른다. DB와 media 폴더를 건드리지 않는다.)
- 기존 v1 화면용 API: /api/scenes, /api/items, /api/export
"""

from __future__ import annotations

import csv
import io
import json
import shutil
import tempfile
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import db
from .config import (
    MEDIA_DIR,
    allowed_hosts,
    allowed_origins,
    get_env_settings,
    max_upload_bytes,
)
from .schemas import (
    BatchSearchRequest,
    BatchSearchResult,
    BoxPayload,
    CapabilitiesOut,
    DetectOut,
    FigureItemOut,
    IdentifyOut,
    IdentifyProviderName,
    ItemUpdatePayload,
    NotionExportRequest,
    NotionExportResult,
    SceneOut,
    SearchRequest,
    SettingsStatusOut,
)
from .services import printed, vision
from .services.notion_export import InvalidDatabaseIdError, NotionError, export_items_to_notion
from .services.search import (
    ProviderNotConfiguredError,
    SearchProvider,
    build_provider,
    infer_major_category,
)

API_VERSION = 2
# 비울 수 있는 칸. 나머지 칸은 null이 오면 무시한다(DB에서 NOT NULL).
NULLABLE_FIELDS = {"purchase_price", "shelf_location"}


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.init_db()
    yield


# v2는 /openapi.json의 title이 "Figure-DB"로 시작하는지로 이 서버를 알아본다. 바꾸지 않는다.
app = FastAPI(title="Figure-DB MVP API", version="0.2.0", lifespan=lifespan)


@app.middleware("http")
async def reject_foreign_origin(request: Request, call_next):
    """다른 웹페이지가 이 로컬 API를 부르지 못하게 한다.

    브라우저는 교차 출처 요청에 Origin을 붙인다. 허용 목록에 없으면 실행하지 않는다.
    Origin이 없는 요청(서버끼리의 호출, curl, 같은 출처의 GET)은 그대로 받는다.
    """
    origin = request.headers.get("origin")
    if origin and origin.rstrip("/") not in allowed_origins():
        return JSONResponse(
            status_code=403,
            content={"detail": "허용되지 않은 출처입니다. FIGURE_DB_ALLOWED_ORIGINS에 더하세요."},
        )
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins(),
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=allowed_hosts())

app.mount("/media", StaticFiles(directory=str(MEDIA_DIR)), name="media")


# ---------------------------------------------------------------- 공통 도우미


def _read_upload(file: UploadFile) -> bytes:
    limit = max_upload_bytes()
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(
            status_code=413,
            detail=f"파일이 너무 큽니다. 한 장에 {limit // (1024 * 1024)}MB까지 올릴 수 있습니다.",
        )
    if not data:
        raise HTTPException(status_code=400, detail="빈 파일입니다.")
    return data


def _load_upload_image(file: UploadFile) -> Image.Image:
    try:
        return vision.load_image_bytes(_read_upload(file))
    except vision.InvalidImageError as exc:
        raise HTTPException(status_code=400, detail="이미지 파일을 읽지 못했습니다.") from exc


def _detect(image: Image.Image, box_threshold: float, prompt: str | None = None):
    try:
        return vision.detect_boxes(
            image, prompt=vision.normalize_prompt(prompt), box_threshold=box_threshold
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"탐지에 실패했습니다: {exc}") from exc


def _provider(name: str) -> SearchProvider:
    try:
        return build_provider(name, get_env_settings())
    except ProviderNotConfiguredError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _unlink_media(rel_path: str | None) -> None:
    if rel_path:
        (MEDIA_DIR / rel_path).unlink(missing_ok=True)


def _clamped_box(box: list[int], scene_row) -> list[int]:
    clamped = vision.clamp_box(box, scene_row["width"], scene_row["height"])
    if clamped is None:
        raise HTTPException(status_code=400, detail="박스가 사진 밖에 있습니다.")
    return clamped


# ---------------------------------------------------------------- 상태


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


@app.get("/api/capabilities", response_model=CapabilitiesOut)
def capabilities() -> CapabilitiesOut:
    env = get_env_settings()
    providers = [
        name
        for name, key in (("gemini", "gemini_api_key"), ("serpapi", "serpapi_api_key"))
        if env[key]
    ]
    return CapabilitiesOut(
        api_version=API_VERSION,
        identify_providers=providers,
        max_upload_mb=max_upload_bytes() / (1024 * 1024),
        printed_check=printed.enabled(),
        **vision.status(),
    )


# ---------------------------------------------------------------- 저장 없는 AI API


@app.post("/api/detect", response_model=DetectOut)
def detect_only(
    file: UploadFile = File(...),
    box_threshold: float = Form(default=0.28, ge=0.05, le=0.95),
    prompt: str | None = Form(default=None, max_length=200),
    check_printed: bool = Form(default=False),
) -> DetectOut:
    """사진에서 피규어 박스만 찾아 돌려준다. 아무것도 저장하지 않는다.

    check_printed를 켜면 박스마다 인쇄된 그림인지 표시한다. 박스를 빼지는 않는다.
    """
    image = _load_upload_image(file)
    detections = _detect(image, box_threshold, prompt)
    scores = printed.printed_scores(image, [box for box, _, _ in detections]) if check_printed else None
    return DetectOut(
        width=image.size[0],
        height=image.size[1],
        box_threshold=box_threshold,
        printed_checked=scores is not None,
        boxes=[
            {
                "box": box,
                "score": round(score, 4),
                "label": label,
                "printed": None if scores is None else scores[i] >= printed.PRINTED_AT,
                "printed_score": None if scores is None else round(scores[i], 4),
            }
            for i, (box, score, label) in enumerate(detections)
        ],
    )


@app.post("/api/matting")
def matting_only(
    file: UploadFile = File(...),
    background: Literal["transparent", "white"] = Form(default="transparent"),
) -> Response:
    """배경을 지운 이미지를 돌려준다. transparent는 PNG, white는 JPEG."""
    image = _load_upload_image(file)
    try:
        rgba = vision.matting_rgba(image)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"배경 지우기에 실패했습니다: {exc}") from exc
    buf = io.BytesIO()
    if background == "white":
        vision.on_white(rgba).save(buf, format="JPEG", quality=92)
        return Response(content=buf.getvalue(), media_type="image/jpeg")
    rgba.save(buf, format="PNG")
    return Response(content=buf.getvalue(), media_type="image/png")


@app.post("/api/identify", response_model=IdentifyOut)
def identify_only(
    file: UploadFile = File(...),
    provider: IdentifyProviderName = Form(default="gemini"),
    top_k: int = Form(default=3, ge=1, le=5),
) -> IdentifyOut:
    """피규어 한 개를 자른 사진으로 제품 후보를 찾는다. 유료 API를 부른다."""
    image = _load_upload_image(file)
    names = ["gemini", "serpapi"] if provider == "both" else [provider]

    candidates: list[dict] = []
    errors: dict[str, str] = {}
    built: dict[str, SearchProvider] = {}
    for name in names:
        try:
            built[name] = build_provider(name, get_env_settings())
        except ProviderNotConfiguredError as exc:
            errors[name] = str(exc)
    # 부를 수 있는 곳이 하나도 없으면 외부 서비스의 실패(502)가 아니라 설정 문제다
    if not built:
        raise HTTPException(status_code=400, detail=" / ".join(errors.values()))

    tmp = tempfile.NamedTemporaryFile(suffix=".jpg", delete=False)
    tmp_path = Path(tmp.name)
    try:
        image.save(tmp, format="JPEG", quality=95)
        tmp.close()

        def _run(name: str) -> tuple[str, list[dict] | None, str | None]:
            try:
                return name, built[name].search(tmp_path, top_k=top_k), None
            except Exception as exc:
                return name, None, str(exc)

        with ThreadPoolExecutor(max_workers=len(built)) as pool:
            for name, found, err in pool.map(_run, list(built)):
                if found is None:
                    errors[name] = err or "알 수 없는 오류"
                else:
                    candidates.extend({**c, "provider": name} for c in found)
    finally:
        tmp.close()
        tmp_path.unlink(missing_ok=True)

    if errors and len(errors) == len(names):
        raise HTTPException(
            status_code=502, detail="식별에 실패했습니다: " + " / ".join(errors.values())
        )
    return IdentifyOut(candidates=candidates, errors=errors)


# ---------------------------------------------------------------- 사진(scene)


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
def upload_and_detect_scene(
    file: UploadFile = File(...),
    shelf_location: float | None = Form(default=None),
    box_threshold: float = Form(default=0.28, ge=0.05, le=0.95),
) -> dict:
    # 동기 함수라 FastAPI가 작업 스레드에서 돌린다. 탐지하는 동안에도 다른 요청에 답한다.
    oriented = _load_upload_image(file)
    # 탐지가 끝난 뒤에만 저장한다. 실패하면 빈 사진이 목록에 남지 않는다.
    detections = _detect(oriented, box_threshold)

    scene_id = uuid.uuid4().hex[:10]
    scene_dir = MEDIA_DIR / scene_id
    try:
        scene_dir.mkdir(parents=True, exist_ok=True)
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
        for box, score, label in detections:
            item_id = uuid.uuid4().hex[:10]
            raw_rel = f"{scene_id}/raw/{item_id}.jpg"
            vision.crop_raw_only(oriented, box, MEDIA_DIR / raw_rel)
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
    except Exception:
        db.delete_scene(scene_id)
        shutil.rmtree(scene_dir, ignore_errors=True)
        raise

    scene = db.get_scene(scene_id)
    assert scene is not None
    return scene


@app.delete("/api/scenes/{scene_id}")
def remove_scene(scene_id: str, force: bool = False) -> dict[str, bool]:
    if not db.get_scene_row(scene_id):
        raise HTTPException(status_code=404, detail="Scene not found")
    confirmed = db.count_confirmed_items(scene_id)
    if confirmed and not force:
        raise HTTPException(
            status_code=409,
            detail=(
                f"확정한 피규어 {confirmed}개가 이 사진에 묶여 있어 함께 지워집니다. "
                "그래도 지우려면 force=true로 다시 요청하세요."
            ),
        )
    db.delete_scene(scene_id)
    shutil.rmtree(MEDIA_DIR / scene_id, ignore_errors=True)
    return {"deleted": True}


@app.post("/api/scenes/{scene_id}/items", response_model=FigureItemOut)
def add_manual_box(scene_id: str, payload: BoxPayload) -> dict:
    sr = db.get_scene_row(scene_id)
    if not sr:
        raise HTTPException(status_code=404, detail="Scene not found")
    box = _clamped_box(payload.box, sr)

    image = vision.load_oriented_rgb(MEDIA_DIR / sr["image_path"])
    item_id = uuid.uuid4().hex[:10]
    raw_rel = f"{scene_id}/raw/{item_id}.jpg"
    vision.crop_raw_only(image, box, MEDIA_DIR / raw_rel)

    return db.insert_item(
        item_id=item_id,
        scene_id=scene_id,
        box=box,
        detect_score=1.0,
        detect_label=payload.label,
        raw_crop_path=raw_rel,
        white_crop_path=None,
        shelf_location=sr["shelf_location"],
    )


# ---------------------------------------------------------------- 박스(item)


@app.patch("/api/items/{item_id}/box", response_model=FigureItemOut)
def recrop_item_box(item_id: str, payload: BoxPayload) -> dict:
    ir = db.get_item_row(item_id)
    if not ir:
        raise HTTPException(status_code=404, detail="Item not found")
    sr = db.get_scene_row(ir["scene_id"])
    if not sr:
        raise HTTPException(status_code=404, detail="Parent scene not found")
    box = _clamped_box(payload.box, sr)

    image = vision.load_oriented_rgb(MEDIA_DIR / sr["image_path"])
    # 같은 주소에 덮어쓰면 브라우저가 예전 크롭을 계속 보여 준다. 새 이름으로 저장한다.
    raw_rel = f"{ir['scene_id']}/raw/{item_id}-{uuid.uuid4().hex[:6]}.jpg"
    vision.crop_raw_only(image, box, MEDIA_DIR / raw_rel)

    updated = db.update_item_box(item_id, box, raw_rel, None)
    assert updated is not None
    _unlink_media(ir["raw_crop_path"])
    _unlink_media(ir["white_crop_path"])
    return updated


def _resolve_item_image_path(item_row, variant: str) -> Path:
    raw_abs = MEDIA_DIR / item_row["raw_crop_path"]
    if variant != "white":
        return raw_abs
    # 크롭 파일 이름을 따라가므로 영역을 다시 잡으면 누끼도 새 주소가 된다
    white_rel = item_row["white_crop_path"] or f"{item_row['scene_id']}/white/{raw_abs.stem}.jpg"
    white_abs = MEDIA_DIR / white_rel
    if white_abs.exists() and item_row["white_crop_path"] == white_rel:
        return white_abs
    if not white_abs.exists():
        vision.generate_white_matting(raw_abs, white_abs)
    # 누끼를 만드는 몇 초 사이에 영역이 바뀌었으면 이 누끼는 옛 영역의 것이다. 검색에 보내지 않고 버린다
    if not db.set_white_crop_path(item_row["id"], white_rel, item_row["raw_crop_path"]):
        _unlink_media(white_rel)
        raise RuntimeError("누끼를 만드는 사이에 박스가 바뀌었습니다. 다시 검색해 주세요.")
    return white_abs


@app.post("/api/items/{item_id}/search", response_model=FigureItemOut)
def search_item(item_id: str, payload: SearchRequest) -> dict:
    ir = db.get_item_row(item_id)
    if not ir:
        raise HTTPException(status_code=404, detail="Item not found")
    provider = _provider(payload.provider)
    try:
        img_path = _resolve_item_image_path(ir, payload.variant)
        candidates = provider.search(img_path, top_k=payload.top_k)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Search failed: {exc}") from exc
    updated = db.save_item_candidates(item_id, candidates, payload.provider)
    if updated is None:
        raise HTTPException(status_code=404, detail="Item not found")
    return updated


@app.post("/api/scenes/{scene_id}/search-batch", response_model=BatchSearchResult)
def search_scene_batch(scene_id: str, payload: BatchSearchRequest) -> BatchSearchResult:
    """여러 박스를 한꺼번에 식별한다.

    item_ids를 주지 않으면 아직 식별하지 않은(detected) 박스만 돌린다.
    확정한 박스까지 유료 검색을 다시 돌리는 일이 없게 하기 위해서다.
    """
    scene = db.get_scene(scene_id)
    if not scene:
        raise HTTPException(status_code=404, detail="Scene not found")
    # 키가 없으면 일꾼을 띄우기 전에 알린다
    _provider(payload.provider)

    if payload.item_ids is not None:
        wanted = set(payload.item_ids)
        target_ids = [it["id"] for it in scene["items"] if it["id"] in wanted]
    else:
        target_ids = [it["id"] for it in scene["items"] if it["status_state"] == "detected"]

    if not target_ids:
        return BatchSearchResult(items=[], errors=[])

    def _run_one(item_id: str) -> tuple[str, list[dict] | None, str | None]:
        try:
            ir = db.get_item_row(item_id)
            if ir is None:
                return item_id, None, "박스가 없습니다."
            img_path = _resolve_item_image_path(ir, payload.variant)
            prov = build_provider(payload.provider, get_env_settings())
            return item_id, prov.search(img_path, top_k=payload.top_k), None
        except Exception as exc:
            return item_id, None, str(exc)

    with ThreadPoolExecutor(max_workers=min(6, len(target_ids))) as pool:
        outcomes = list(pool.map(_run_one, target_ids))

    items: list[dict] = []
    errors: list[dict[str, str]] = []
    for item_id, candidates, err in outcomes:
        if candidates is not None:
            updated = db.save_item_candidates(item_id, candidates, payload.provider)
            if updated is not None:
                items.append(updated)
            continue
        errors.append({"item_id": item_id, "error": err or "알 수 없는 오류"})
        existing = db.get_item_row(item_id)
        if existing is not None:
            items.append(db.row_to_item_dict(existing))

    if errors and len(errors) == len(target_ids):
        raise HTTPException(status_code=502, detail=f"Batch search failed: {errors[0]['error']}")

    return BatchSearchResult(items=items, errors=errors)


@app.get("/api/items", response_model=list[FigureItemOut])
def get_items(status_state: str | None = None) -> list[dict]:
    return db.list_items(status_state=status_state)


@app.patch("/api/items/{item_id}", response_model=FigureItemOut)
def update_item(item_id: str, payload: ItemUpdatePayload) -> dict:
    # exclude_unset: 보낸 칸만 고친다. 가격·위치는 null을 보내 비울 수 있다.
    updates = {
        k: v
        for k, v in payload.model_dump(exclude_unset=True).items()
        if v is not None or k in NULLABLE_FIELDS
    }
    if "item_type" in updates and "major_category" not in updates:
        updates["major_category"] = infer_major_category(updates["item_type"])
    updated = db.update_item_fields(item_id, updates)
    if not updated:
        raise HTTPException(status_code=404, detail="Item not found")
    return updated


@app.delete("/api/items/{item_id}")
def remove_item(item_id: str) -> dict[str, bool]:
    ir = db.get_item_row(item_id)
    if not ir or not db.delete_item(item_id):
        raise HTTPException(status_code=404, detail="Item not found")
    _unlink_media(ir["raw_crop_path"])
    _unlink_media(ir["white_crop_path"])
    return {"deleted": True}


# ---------------------------------------------------------------- 내보내기


@app.get("/api/export/json")
def export_json(status_state: str | None = "confirmed") -> Response:
    items = db.list_items(status_state=status_state)
    content = json.dumps(items, ensure_ascii=False, indent=2)
    return Response(
        content=content,
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="figure-collection.json"'},
    )


def _csv_text(value: str | None) -> str:
    """엑셀이 수식으로 실행하지 않도록 막는다. v2의 가져오기(io.ts의 unguard)가 같은 규칙으로 되돌린다."""
    text = value or ""
    return f"'{text}" if text.startswith(("=", "+", "-", "@", "\t", "\r")) else text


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
                _csv_text(it["character_name"]),
                _csv_text(it["major_category"]),
                _csv_text(it["item_type"]),
                _csv_text(it["genre"]),
                _csv_text(it["series_name"]),
                _csv_text(it["collection_status"]),
                _csv_text(it["selection_flag"]),
                _csv_text(it["purchase_year"]),
                it["purchase_price"] if it["purchase_price"] is not None else "",
                it["shelf_location"] if it["shelf_location"] is not None else "",
                _csv_text(it["product_title"]),
                _csv_text(it["reference_url"]),
                _csv_text(it["thumbnail_url"]),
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

    try:
        result = export_items_to_notion(token, database_id, to_export, payload.include_similar)
    except InvalidDatabaseIdError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except NotionError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    for exp in result["exported"]:
        db.update_item_fields(exp["item_id"], {"notion_page_id": exp["notion_page_id"]})

    return NotionExportResult(
        exported=result["exported"],
        skipped=skipped + result["skipped"],
        errors=result["errors"],
        warnings=result["warnings"],
    )
