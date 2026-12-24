"""Pydantic schemas for API requests and responses."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

SearchProviderName = Literal["gemini", "serpapi"]
IdentifyProviderName = Literal["gemini", "serpapi", "both"]
CropVariant = Literal["white", "raw"]
StatusState = Literal["detected", "identified", "confirmed"]


class SearchCandidateOut(BaseModel):
    title: str
    url: str = ""
    source_domain: str = ""
    thumbnail: str | None = None
    score: float = 0.0
    inferred_type: str = "기타"
    character_ko: str = ""
    series_ko: str = ""
    provider: str = ""  # gemini | serpapi (예전에 저장된 후보는 빈 문자열)


class FigureItemOut(BaseModel):
    id: str
    scene_id: str
    box: list[int]  # [x1, y1, x2, y2]
    detect_score: float
    detect_label: str
    status_state: str  # detected | identified | confirmed
    raw_crop_url: str
    white_crop_url: str | None = None
    candidates: list[SearchCandidateOut] = Field(default_factory=list)
    character_name: str = ""
    product_title: str = ""
    major_category: str = "피규어"
    item_type: str = "기타"
    genre: str = "애니"
    series_name: str = ""
    collection_status: str = "보유"
    selection_flag: str = "필요"
    purchase_year: str = ""
    purchase_price: float | None = None
    shelf_location: float | None = None
    reference_url: str = ""
    thumbnail_url: str = ""
    notion_page_id: str | None = None
    updated_at: str


class SceneOut(BaseModel):
    id: str
    filename: str
    shelf_location: float | None = None
    image_url: str
    width: int
    height: int
    created_at: str
    items: list[FigureItemOut] = Field(default_factory=list)


class BoxPayload(BaseModel):
    box: list[int] = Field(..., min_length=4, max_length=4)
    label: str = "manual"

    @model_validator(mode="after")
    def _check_box(self) -> "BoxPayload":
        x1, y1, x2, y2 = self.box
        if min(x1, y1) < 0 or x2 <= x1 or y2 <= y1:
            raise ValueError("box는 [x1, y1, x2, y2]이고 x2 > x1, y2 > y1이어야 합니다.")
        return self


class SearchRequest(BaseModel):
    provider: SearchProviderName = "gemini"
    variant: CropVariant = "raw"
    top_k: int = Field(default=3, ge=1, le=5)


class BatchSearchRequest(BaseModel):
    item_ids: list[str] | None = None
    provider: SearchProviderName = "gemini"
    variant: CropVariant = "raw"
    top_k: int = Field(default=3, ge=1, le=5)


class BatchSearchError(BaseModel):
    item_id: str
    error: str


class BatchSearchResult(BaseModel):
    items: list[FigureItemOut]
    errors: list[BatchSearchError] = Field(default_factory=list)


class ItemUpdatePayload(BaseModel):
    status_state: StatusState | None = None
    character_name: str | None = None
    product_title: str | None = None
    major_category: str | None = None
    item_type: str | None = None
    genre: str | None = None
    series_name: str | None = None
    collection_status: str | None = None
    selection_flag: str | None = None
    purchase_year: str | None = None
    purchase_price: float | None = Field(default=None, ge=0)
    shelf_location: float | None = None
    reference_url: str | None = None
    thumbnail_url: str | None = None


class NotionExportRequest(BaseModel):
    item_ids: list[str] | None = None
    notion_token: str | None = None
    database_id: str | None = None
    include_already_exported: bool = False
    include_similar: bool = False  # Notion에 비슷한 행이 있어도 새로 만든다


class NotionExportResult(BaseModel):
    exported: list[dict[str, Any]]
    skipped: list[dict[str, Any]]
    errors: list[dict[str, Any]]
    warnings: list[str] = []


class SettingsStatusOut(BaseModel):
    gemini_configured: bool
    serpapi_configured: bool
    notion_configured: bool
    notion_database_id_configured: bool


# ---- 저장 없는 AI API (/api/detect, /api/matting, /api/identify) ----


class DetectedBox(BaseModel):
    box: list[int]  # [x1, y1, x2, y2], EXIF 회전을 바로잡은 사진 픽셀 기준
    score: float
    label: str
    printed: bool | None = None  # 포스터·잡지·아크릴에 인쇄된 그림으로 보이는지. 확인하지 않았으면 None
    printed_score: float | None = None  # 0(입체)~1(그림)


class DetectOut(BaseModel):
    width: int
    height: int
    box_threshold: float
    printed_checked: bool = False  # check_printed를 켰어도 모델이나 VRAM이 없으면 False
    boxes: list[DetectedBox]


class IdentifyOut(BaseModel):
    candidates: list[SearchCandidateOut]
    errors: dict[str, str] = Field(default_factory=dict)  # provider -> 실패 이유


class CapabilitiesOut(BaseModel):
    api_version: int
    device: str  # cuda | cpu
    detector: str
    detector_loaded: bool
    printed_check: bool  # check_printed를 쓸 수 있는 설정인지(모델 파일까지 확인하지는 않는다)
    matting_model: str
    matting_loaded: bool
    matting_providers: list[str]
    identify_providers: list[str]  # 키가 설정된 것만
    max_upload_mb: float
