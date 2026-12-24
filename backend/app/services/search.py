"""SearchProvider plugin abstraction: Gemini Search Grounding & SerpAPI Google Lens."""

from __future__ import annotations

import base64
import io
import json
import re
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import requests
from PIL import Image

from ..config import DEFAULT_GEMINI_MODEL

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


def infer_goods_type(title: str) -> str:
    t = title.lower()
    if any(k in t for k in ("nendoroid doll", "ねんどろいどどーる", "넨도로이드 돌", "넨도로이드돌")):
        return "넨도로이드"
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
            "trio-try-it",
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
        for k in (
            "scale",
            "1/7",
            "1/8",
            "1/6",
            "1/4",
            "1/5",
            "스케일",
            "caworks",
            "plum",
            "alter",
            "max factory",
        )
    ):
        return "스케일피규어"
    return "기타"


GOODS_TYPES = (
    "스케일피규어",
    "경품피규어",
    "넨도로이드",
    "아크릴",
    "누이",
    "캔뱃지",
    "키링",
    "브로마이드+포스터",
    "책",
    "블루레이",
    "음악 앨범",
    "카드지갑",
    "옷",
    "기타",
)


def normalize_goods_type(category: str, title: str) -> str:
    """모델이 준 분류가 화면의 선택지에 없으면 제목으로 다시 짐작한다."""
    category = (category or "").strip()
    return category if category in GOODS_TYPES else infer_goods_type(title)


def _http_url(url: Any) -> str:
    url = str(url or "").strip()
    return url if url.startswith(("http://", "https://")) else ""


class UnreadableResponseError(ValueError):
    """모델이 답은 했지만 후보 목록으로 읽을 수 없다."""


def parse_candidates(raw_text: str) -> list[dict[str, Any]]:
    """모델 답변에서 후보 배열을 꺼낸다.

    코드 블록, 앞뒤 설명, `[1]` 같은 인용 표시가 섞여 있어도 객체 배열만 찾는다.
    """
    text = (raw_text or "").strip()
    if not text:
        return []
    decoder = json.JSONDecoder()
    saw_empty_list = False
    for match in re.finditer(r"\[", text):
        try:
            value, _ = decoder.raw_decode(text[match.start():])
        except json.JSONDecodeError:
            continue
        if not isinstance(value, list):
            continue
        if not value:
            saw_empty_list = True
            continue
        if all(isinstance(v, dict) for v in value):
            return value
    for match in re.finditer(r"\{", text):
        try:
            value, _ = decoder.raw_decode(text[match.start():])
        except json.JSONDecodeError:
            continue
        if isinstance(value, dict) and value.get("title"):
            return [value]
    if saw_empty_list:
        return []
    raise UnreadableResponseError("검색 모델의 답변을 후보 목록으로 읽지 못했습니다.")


def infer_major_category(item_type: str) -> str:
    if item_type in ("스케일피규어", "경품피규어", "넨도로이드"):
        return "피규어"
    if item_type in ("아크릴", "캔뱃지", "키링", "브로마이드+포스터", "카드지갑"):
        return "소형·지류 굿즈"
    if item_type in ("책", "블루레이", "음악 앨범"):
        return "서적·미디어"
    if item_type in ("누이", "옷"):
        return "인형·의류·기타"
    return "피규어"


def _normalize_domain(url: str) -> str:
    host = urlparse(url).netloc.lower()
    return host[4:] if host.startswith("www.") else host


def _domain_weight(domain: str) -> int:
    for noise in NOISE_DOMAINS:
        if domain == noise or domain.endswith("." + noise):
            return -100
    for trusted, weight in TRUSTED_DOMAINS.items():
        if domain == trusted or domain.endswith("." + trusted):
            return weight
    return 0


def _compress_under_limit(image_path: Path, max_bytes: int = 480_000) -> bytes:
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
    def search(self, image_path: Path, top_k: int = 3) -> list[dict[str, Any]]:
        raise NotImplementedError


class SerpApiError(RuntimeError):
    """SerpAPI로 찾지 못했다. 메시지는 화면에 그대로 보여 줄 수 있다."""


def _call_serpapi(method: str, path: str, **kwargs: Any) -> dict[str, Any]:
    """SerpAPI를 부른다.

    키가 요청 주소에 들어가고 requests의 오류 문구에는 그 주소가 섞이므로, 그 문구를 밖으로 내보내지 않는다.
    """
    try:
        resp = requests.request(method, f"https://serpapi.com/{path}", timeout=30, **kwargs)
    except requests.Timeout:
        raise SerpApiError("SerpAPI가 제때 답하지 않았습니다. 잠시 뒤 다시 해 주세요.") from None
    except requests.RequestException:
        raise SerpApiError("SerpAPI에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.") from None
    if resp.status_code == 401:
        raise SerpApiError("SerpAPI 키가 올바르지 않습니다. .env의 SERPAPI_API_KEY를 확인해 주세요.")
    if resp.status_code == 429:
        raise SerpApiError("SerpAPI 사용 한도를 넘었습니다.")
    if not resp.ok:
        raise SerpApiError(f"SerpAPI가 요청을 거절했습니다({resp.status_code}).")
    try:
        return resp.json()
    except ValueError:
        raise SerpApiError("SerpAPI의 답을 읽지 못했습니다.") from None


class SerpApiLensProvider(SearchProvider):
    name = "serpapi"

    def __init__(self, api_key: str):
        self.api_key = api_key

    def search(self, image_path: Path, top_k: int = 3) -> list[dict[str, Any]]:
        img_bytes = _compress_under_limit(image_path)
        uploaded = _call_serpapi(
            "POST",
            "image",
            files={"image": (image_path.name, img_bytes, "image/jpeg")},
            data={"api_key": self.api_key},
        )
        if not uploaded.get("image_id"):
            raise SerpApiError("SerpAPI가 사진을 받지 않았습니다.")
        found = _call_serpapi(
            "GET",
            "search",
            params={
                "engine": "google_lens",
                "image_id": uploaded["image_id"],
                "api_key": self.api_key,
                "hl": "en",
            },
        )
        raw_matches = found.get("visual_matches", [])

        candidates: list[dict[str, Any]] = []
        for idx, m in enumerate(raw_matches):
            url = (m.get("link") or "").strip()
            title = (m.get("title") or "").strip()
            if not url or not title:
                continue
            domain = _normalize_domain(url)
            score = float(max(1, 30 - idx) + _domain_weight(domain))
            if score < 0:
                continue
            candidates.append(
                {
                    "title": title,
                    "url": url,
                    "source_domain": domain,
                    "thumbnail": m.get("thumbnail"),
                    "score": score,
                    "inferred_type": infer_goods_type(title),
                    "character_ko": "",
                    "series_ko": "",
                }
            )

        seen_urls: set[str] = set()
        seen_titles: set[str] = set()
        ranked: list[dict[str, Any]] = []
        for c in sorted(candidates, key=lambda x: x["score"], reverse=True):
            clean_url = c["url"].split("?")[0].rstrip("/")
            norm_title = re.sub(
                r"[^a-z0-9가-힣ぁ-んァ-ヶ一-龥]+", "", c["title"].lower()
            )[:40]
            if clean_url in seen_urls or (norm_title and norm_title in seen_titles):
                continue
            seen_urls.add(clean_url)
            if norm_title:
                seen_titles.add(norm_title)
            ranked.append(c)
            if len(ranked) >= top_k:
                break
        return ranked


class GeminiGroundingProvider(SearchProvider):
    name = "gemini"

    def __init__(
        self,
        api_key: str,
        model: str = DEFAULT_GEMINI_MODEL,
        thinking_level: str = "low",
    ):
        from google import genai

        self.client = genai.Client(api_key=api_key)
        self.model = model
        self.thinking_level = thinking_level

    def search(self, image_path: Path, top_k: int = 3) -> list[dict[str, Any]]:
        img_bytes = _compress_under_limit(image_path, max_bytes=1_500_000)
        b64_img = base64.b64encode(img_bytes).decode("utf-8")

        prompt = (
            "이 이미지 속 애니메이션 피규어(또는 굿즈)를 식별하고 Google Search로 빠르게 검증해.\n"
            "비용과 속도를 위해 Google Search는 1회(최대 1~2개 핵심 쿼리)만 실행하고, 추가 재검색 루프를 돌리지 마.\n"
            f"가장 일치하는 실제 공식 제품 후보 최대 {top_k}개를 아래 JSON 배열 형식으로만 답해. 다른 설명은 쓰지 마:\n"
            '[{"title": "정확한 제품 풀네임(제조사/라인업 포함)", "character_ko": "한국어 캐릭터명(예: 메구밍)", '
            '"series_ko": "한국어 작품명(예: 이 멋진 세계에 축복을!)", '
            '"category": "넨도로이드|스케일피규어|경품피규어|아크릴|누이|기타", '
            '"url": "참고 URL(없으면 빈 문자열)"}]'
        )

        interaction = self.client.interactions.create(
            model=self.model,
            input=[
                {"type": "text", "text": prompt},
                {"type": "image", "data": b64_img, "mime_type": "image/jpeg"},
            ],
            tools=[{"type": "google_search"}],
            generation_config={"thinking_level": self.thinking_level},
        )

        citations: list[str] = []
        for step in getattr(interaction, "steps", []) or []:
            if getattr(step, "type", None) == "model_output":
                for block in getattr(step, "content", []) or []:
                    for ann in getattr(block, "annotations", []) or []:
                        if getattr(ann, "type", None) == "url_citation" and getattr(
                            ann, "url", None
                        ):
                            citations.append(ann.url)

        parsed = parse_candidates(interaction.output_text or "")

        results: list[dict[str, Any]] = []
        for idx, item in enumerate(parsed[:top_k]):
            title = str(item.get("title") or "").strip()
            if not title:
                continue
            url = _http_url(item.get("url"))
            if not url and idx < len(citations):
                url = _http_url(citations[idx])
            results.append(
                {
                    "title": title,
                    "url": url,
                    "source_domain": _normalize_domain(url) if url else "gemini",
                    "thumbnail": None,
                    "score": float(100 - idx * 10),
                    "inferred_type": normalize_goods_type(str(item.get("category") or ""), title),
                    "character_ko": str(item.get("character_ko") or "").strip(),
                    "series_ko": str(item.get("series_ko") or "").strip(),
                }
            )
        return results


class ProviderNotConfiguredError(ValueError):
    """키가 없거나 모르는 검색기."""


def build_provider(name: str, env: dict[str, str]) -> SearchProvider:
    if name == "gemini":
        if not env.get("gemini_api_key"):
            raise ProviderNotConfiguredError("GEMINI_API_KEY가 .env에 설정되어 있지 않습니다.")
        return GeminiGroundingProvider(
            env["gemini_api_key"], model=env.get("gemini_model") or DEFAULT_GEMINI_MODEL
        )
    if name == "serpapi":
        if not env.get("serpapi_api_key"):
            raise ProviderNotConfiguredError("SERPAPI_API_KEY가 .env에 설정되어 있지 않습니다.")
        return SerpApiLensProvider(env["serpapi_api_key"])
    raise ProviderNotConfiguredError(f"Unknown provider: {name}")
