"""Pydantic schemas for API requests and responses."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

SearchProviderName = Literal["gemini", "serpapi"]
CropVariant = Literal["white", "raw"]


class SearchCandidateOut(BaseModel):
    title: str
    url: str = ""
    source_domain: str = ""
    thumbnail: str | None = None
    score: float = 0.0
    inferred_type: str = "기타"
    character_ko: str = ""
    series_ko: str = ""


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


class SearchRequest(BaseModel):
    provider: SearchProviderName = "gemini"
    variant: CropVariant = "white"
    top_k: int = Field(default=3, ge=1, le=5)


class BatchSearchRequest(BaseModel):
    item_ids: list[str] | None = None
    provider: SearchProviderName = "gemini"
    variant: CropVariant = "white"
    top_k: int = Field(default=3, ge=1, le=5)


class ItemUpdatePayload(BaseModel):
    status_state: str | None = None
    character_name: str | None = None
    product_title: str | None = None
    major_category: str | None = None
    item_type: str | None = None
    genre: str | None = None
    series_name: str | None = None
    collection_status: str | None = None
    selection_flag: str | None = None
    purchase_year: str | None = None
    purchase_price: float | None = None
    shelf_location: float | None = None
    reference_url: str | None = None
    thumbnail_url: str | None = None


class NotionExportRequest(BaseModel):
    item_ids: list[str] | None = None
    notion_token: str | None = None
    database_id: str | None = None
    include_already_exported: bool = False


class NotionExportResult(BaseModel):
    exported: list[dict[str, Any]]
    skipped: list[dict[str, Any]]
    errors: list[dict[str, Any]]


class SettingsStatusOut(BaseModel):
    gemini_configured: bool
    serpapi_configured: bool
    notion_configured: bool
    notion_database_id_configured: bool
