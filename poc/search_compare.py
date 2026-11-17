"""Phase 2 PoC: SearchProvider 플러그인 구조 기반 피규어 식별 Top 3 비교 스크립트."""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import re
from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass
from pathlib import Path
from urllib.parse import urlparse

import requests
from dotenv import load_dotenv
from PIL import Image

# 신뢰 도메인 가중치 (높을수록 우선순위 상승)
TRUSTED_DOMAINS: dict[str, int] = {
    "myfigurecollection.net": 50,
    "goodsmile.info": 45,
    "goodsmile.com": 45,
    "goodsmileshop.com": 45,
    "amiami.com": 40,
    "amiami.jp": 40,
    "1999.co.jp": 35,
    "mandarake.co.jp": 35,
    "hlj.com": 30,
    "kotobukiya.co.jp": 30,
    "figure.co.kr": 25,
    "ruriweb.com": 15,
}

NOISE_DOMAINS = {
    "pinterest.com",
    "pinterest.co.kr",
    "instagram.com",
    "tiktok.com",
    "facebook.com",
    "aliexpress.com",
    "ko.aliexpress.com",
    "temu.com",
    "youtube.com",
}


@dataclass
class SearchCandidate:
    title: str
    url: str
    source_domain: str
    thumbnail: str | None
    score: float
    inferred_type: str  # Notion GOODS LIST '종류' 추정값
    extra: dict | None = None


def infer_goods_type(title: str) -> str:
    """제품명 키워드 규칙으로 노션 DB '종류' 옵션을 추정한다."""
    t = title.lower()
    if any(k in t for k in ("nendoroid", "ねんどろいど", "넨도로이드", "넨도")):
        return "넨도로이드"
    if any(k in t for k in ("acrylic", "アクスタ", "아크릴")):
        return "아크릴"
    if any(k in t for k in ("plush", "nuigurumi", "ぬいぐるみ", "누이")):
        return "누이"
    if any(
        k in t
        for k in (
            "prize",
            "luminasta",
            "bicute",
            "coreful",
            "amp+",
            "spm",
            "relax time",
            "banpresto",
            "taito",
            "sega",
            "furyu",
            "pop up parade",
            "경품",
        )
    ):
        return "경품피규어"
    if any(
        k in t
        for k in ("scale", "1/7", "1/8", "1/6", "1/4", "1/5", "스케일", "plum", "alter", "max factory")
    ):
        return "스케일피규어"
    return "기타"


def normalize_domain(url: str) -> str:
    host = urlparse(url).netloc.lower()
    return host[4:] if host.startswith("www.") else host


def domain_weight(domain: str) -> int:
    for noise in NOISE_DOMAINS:
        if domain == noise or domain.endswith("." + noise):
            return -100
    for trusted, weight in TRUSTED_DOMAINS.items():
        if domain == trusted or domain.endswith("." + trusted):
            return weight
    return 0


def deduplicate_and_rank(candidates: list[SearchCandidate], top_k: int = 3) -> list[SearchCandidate]:
    seen_urls: set[str] = set()
    seen_titles: set[str] = set()
    ranked: list[SearchCandidate] = []

    for c in sorted(candidates, key=lambda x: x.score, reverse=True):
        if c.score < 0:
            continue
        clean_url = c.url.split("?")[0].rstrip("/")
        norm_title = re.sub(r"[^a-z0-9가-힣ぁ-んァ-ヶ一-龥]+", "", c.title.lower())[:40]
        if clean_url in seen_urls or (norm_title and norm_title in seen_titles):
            continue
        seen_urls.add(clean_url)
        if norm_title:
            seen_titles.add(norm_title)
        ranked.append(c)
        if len(ranked) >= top_k:
            break
    return ranked


def compress_under_limit(image_path: Path, max_bytes: int = 480_000) -> bytes:
    """SerpAPI /image 500KB 제한에 맞춰 JPEG 바이트로 리사이즈/압축한다."""
    with Image.open(image_path) as img:
        rgb = img.convert("RGB")
        rgb.thumbnail((1024, 1024))
        for quality in (90, 80, 70, 55):
            buf = io.BytesIO()
            rgb.save(buf, format="JPEG", quality=quality)
            data = buf.getvalue()
            if len(data) <= max_bytes:
                return data
        rgb.thumbnail((640, 640))
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=60)
        return buf.getvalue()


class SearchProvider(ABC):
    name: str

    @abstractmethod
    def search(self, image_path: Path, top_k: int = 3) -> list[SearchCandidate]:
        raise NotImplementedError


class SerpApiLensProvider(SearchProvider):
    name = "serpapi_lens"

    def __init__(self, api_key: str):
        self.api_key = api_key

    def search(self, image_path: Path, top_k: int = 3) -> list[SearchCandidate]:
        img_bytes = compress_under_limit(image_path)
        upload_resp = requests.post(
            "https://serpapi.com/image",
            files={"image": (image_path.name, img_bytes, "image/jpeg")},
            data={"api_key": self.api_key},
            timeout=30,
        )
        upload_resp.raise_for_status()
        image_id = upload_resp.json()["image_id"]

        search_resp = requests.get(
            "https://serpapi.com/search",
            params={
                "engine": "google_lens",
                "image_id": image_id,
                "api_key": self.api_key,
                "hl": "en",
            },
            timeout=30,
        )
        search_resp.raise_for_status()
        payload = search_resp.json()

        raw_matches = payload.get("visual_matches", [])
        candidates: list[SearchCandidate] = []
        for rank_idx, m in enumerate(raw_matches):
            url = m.get("link", "")
            title = m.get("title", "").strip()
            if not url or not title:
                continue
            domain = normalize_domain(url)
            base_score = max(1, 30 - rank_idx) + domain_weight(domain)
            candidates.append(
                SearchCandidate(
                    title=title,
                    url=url,
                    source_domain=domain,
                    thumbnail=m.get("thumbnail"),
                    score=float(base_score),
                    inferred_type=infer_goods_type(title),
                )
            )
        return deduplicate_and_rank(candidates, top_k=top_k)


class GeminiGroundingProvider(SearchProvider):
    name = "gemini_grounding"

    def __init__(self, api_key: str, model: str = "gemini-3.8-flash"):
        from google import genai

        self.client = genai.Client(api_key=api_key)
        self.model = model

    def search(self, image_path: Path, top_k: int = 3) -> list[SearchCandidate]:
        img_bytes = compress_under_limit(image_path, max_bytes=1_500_000)
        b64_img = base64.b64encode(img_bytes).decode("utf-8")

        prompt = (
            "이 이미지 속 애니메이션 피규어(또는 굿즈)를 식별하고 Google Search로 검증해.\n"
            f"가장 일치하는 실제 공식 제품 후보 최대 {top_k}개를 아래 JSON 배열 형식으로만 답해. 다른 설명은 쓰지 마:\n"
            '[{"title": "정확한 제품 풀네임(제조사/라인업 포함)", "character_ko": "한국어 캐릭터명", '
            '"series_ko": "한국어 작품명", "category": "넨도로이드|스케일피규어|경품피규어|아크릴|누이|기타", '
            '"url": "참고 URL(없으면 빈 문자열)"}]'
        )

        interaction = self.client.interactions.create(
            model=self.model,
            input=[
                {"type": "text", "text": prompt},
                {"type": "image", "data": b64_img, "mime_type": "image/jpeg"},
            ],
            tools=[{"type": "google_search"}],
        )

        citations: list[dict[str, str]] = []
        for step in getattr(interaction, "steps", []) or []:
            if getattr(step, "type", None) == "model_output":
                for block in getattr(step, "content", []) or []:
                    for ann in getattr(block, "annotations", []) or []:
                        if getattr(ann, "type", None) == "url_citation":
                            citations.append(
                                {
                                    "title": getattr(ann, "title", "") or "",
                                    "url": getattr(ann, "url", "") or "",
                                }
                            )

        raw_text = (interaction.output_text or "").strip()
        json_match = re.search(r"\[.*\]", raw_text, flags=re.DOTALL)
        parsed = json.loads(json_match.group(0)) if json_match else []

        candidates: list[SearchCandidate] = []
        for idx, item in enumerate(parsed[:top_k]):
            url = item.get("url") or (citations[idx]["url"] if idx < len(citations) else "")
            domain = normalize_domain(url) if url else "gemini"
            title = item.get("title", "").strip()
            candidates.append(
                SearchCandidate(
                    title=title,
                    url=url,
                    source_domain=domain,
                    thumbnail=None,
                    score=float(100 - idx * 10),
                    inferred_type=item.get("category") or infer_goods_type(title),
                    extra={
                        "character_ko": item.get("character_ko", ""),
                        "series_ko": item.get("series_ko", ""),
                    },
                )
            )
        return candidates


def main() -> None:
    load_dotenv()

    parser = argparse.ArgumentParser(description="Phase 2: SearchProvider Top-3 PoC")
    parser.add_argument(
        "--detections",
        type=Path,
        required=True,
        help="Phase 1에서 생성된 detections.json 경로",
    )
    parser.add_argument(
        "--variant",
        choices=["raw", "white", "both"],
        default="white",
        help="검색에 넣을 크롭 이미지 버전 (raw=원본크롭, white=누끼흰배경)",
    )
    parser.add_argument(
        "--provider",
        choices=["serpapi", "gemini", "both"],
        default="both",
    )
    parser.add_argument("--limit", type=int, default=5, help="테스트할 피규어 개수 상한")
    parser.add_argument(
        "--indices",
        type=str,
        default="",
        help="테스트할 탐지 인덱스 쉼표 구분 목록 (예: 3,4,6,7,8,9)",
    )
    parser.add_argument("--gemini-model", default="gemini-3.8-flash")
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args()

    meta = json.loads(args.detections.read_text(encoding="utf-8"))
    detections = meta["detections"]
    if args.indices.strip():
        wanted = {int(x.strip()) for x in args.indices.split(",") if x.strip()}
        detections = [d for d in detections if d["index"] in wanted]
    else:
        detections = detections[: args.limit]

    providers: list[SearchProvider] = []
    if args.provider in ("serpapi", "both"):
        key = os.getenv("SERPAPI_API_KEY", "").strip()
        if key:
            providers.append(SerpApiLensProvider(key))
        else:
            print("[Skip] SERPAPI_API_KEY가 .env에 없습니다.")
    if args.provider in ("gemini", "both"):
        key = os.getenv("GEMINI_API_KEY", "").strip()
        if key:
            providers.append(GeminiGroundingProvider(key, model=args.gemini_model))
        else:
            print("[Skip] GEMINI_API_KEY가 .env에 없습니다.")

    if not providers:
        raise SystemExit("실행 가능한 SearchProvider 키가 없습니다. .env를 확인하세요.")

    variants = ["raw", "white"] if args.variant == "both" else [args.variant]

    report: list[dict] = []
    for det in detections:
        item_res = {
            "index": det["index"],
            "label": det["label"],
            "results": {},
        }
        for var in variants:
            path_str = det["white_crop_path"] if var == "white" else det["raw_crop_path"]
            if not path_str:
                continue
            img_path = Path(path_str)
            for prov in providers:
                key_name = f"{prov.name}:{var}"
                print(f"Searching #{det['index']:02d} ({var}) via {prov.name}...")
                try:
                    cands = prov.search(img_path, top_k=3)
                    item_res["results"][key_name] = [asdict(c) for c in cands]
                except Exception as exc:
                    item_res["results"][key_name] = {"error": str(exc)}
        report.append(item_res)

    out_path = args.out or (args.detections.parent / "search_compare.json")
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nSaved search comparison -> {out_path}")


if __name__ == "__main__":
    main()
