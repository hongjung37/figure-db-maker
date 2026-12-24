"""Local vision pipeline: EXIF transpose, Grounding DINO detection, and BiRefNet matting."""

from __future__ import annotations

import io
import os
import threading
from pathlib import Path
from typing import Any

import torch
from PIL import Image, ImageOps, UnidentifiedImageError
from torchvision.ops import nms

from . import printed

DEFAULT_PROMPT = "anime figure . figurine . nendoroid . doll ."
DETECTOR_ID = "IDEA-Research/grounding-dino-base"
MATTING_MODEL = "birefnet-general-lite"

# 모델은 한 번만 올리고, 추론은 한 번에 하나씩만 돌린다(GPU 메모리와 스레드 안전).
_load_lock = threading.Lock()
_infer_lock = threading.Lock()
_gdino_processor = None
_gdino_model = None
_gdino_device = "cuda" if torch.cuda.is_available() else "cpu"
_rembg_session = None


class InvalidImageError(ValueError):
    """올린 파일이 읽을 수 있는 이미지가 아니다."""


def _get_gdino():
    global _gdino_processor, _gdino_model
    with _load_lock:
        if _gdino_model is None:
            from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor

            _gdino_processor = AutoProcessor.from_pretrained(DETECTOR_ID)
            _gdino_model = AutoModelForZeroShotObjectDetection.from_pretrained(
                DETECTOR_ID
            ).to(_gdino_device)
            _gdino_model.eval()
    return _gdino_processor, _gdino_model


def _matting_gpu_mb() -> int:
    try:
        return max(1024, int(os.getenv("FIGURE_DB_MATTING_GPU_MB", "6144")))
    except ValueError:
        return 6144


def _gpu_matting_providers() -> list | None:
    """누끼를 GPU로 돌릴 수 있으면 CUDA 실행기 설정을, 아니면 None을 준다.

    FIGURE_DB_MATTING_DEVICE: auto(기본) | gpu | cpu.
    auto는 VRAM이 12GB 이상일 때만 GPU를 쓴다. 탐지 모델(약 2.5GB)과 함께 올라가기 때문이다.
    """
    mode = os.getenv("FIGURE_DB_MATTING_DEVICE", "auto").strip().lower()
    if mode == "cpu" or _gdino_device != "cuda":
        return None
    try:
        import onnxruntime as ort

        if "CUDAExecutionProvider" not in ort.get_available_providers():
            return None
        if mode != "gpu" and torch.cuda.get_device_properties(0).total_memory < 12 * 1024**3:
            return None
        # torch가 가져온 CUDA/cuDNN DLL을 onnxruntime이 찾게 한다
        if hasattr(ort, "preload_dlls"):
            ort.preload_dlls()
    except Exception:
        return None
    return [
        (
            "CUDAExecutionProvider",
            {
                # 기본값(EXHAUSTIVE)은 첫 실행에 48초가 걸렸다. DEFAULT는 1초 안쪽이고 그 뒤 속도는 같다.
                "cudnn_conv_algo_search": "DEFAULT",
                # 상한이 없으면 BiRefNet 하나가 VRAM을 11GB 넘게 잡아 탐지 모델과 함께 16GB를 넘긴다.
                # 4GB로는 실행에 실패했고 6GB에서는 속도가 같았다(2026-12-24, RTX 5070 Ti).
                "gpu_mem_limit": str(_matting_gpu_mb() * 1024 * 1024),
                "arena_extend_strategy": "kSameAsRequested",
                "cudnn_conv_use_max_workspace": "0",
            },
        ),
        "CPUExecutionProvider",
    ]


def _new_matting_session(force_cpu: bool = False):
    from rembg import new_session

    gpu = None if force_cpu else _gpu_matting_providers()
    if gpu is not None:
        try:
            return new_session(MATTING_MODEL, providers=gpu)
        except Exception:
            pass  # CUDA 런타임 버전이 안 맞는 경우 등. CPU로 돌아간다.
    return new_session(MATTING_MODEL, providers=["CPUExecutionProvider"])


def _get_rembg_session():
    global _rembg_session
    with _load_lock:
        if _rembg_session is None:
            # 누끼 모델은 처음 돌 때 VRAM을 가장 많이 쓴다. 그림 가리기 모델까지 올라가 있으면
            # 16GB에서도 첫 누끼가 47초 걸렸다. 자리를 비워 주고, 다음 탐지 때 다시 올린다.
            printed.release()
            _rembg_session = _new_matting_session()
    return _rembg_session


def _matting_on_gpu(session) -> bool:
    try:
        return "CUDAExecutionProvider" in session.inner_session.get_providers()
    except Exception:
        return False


def status() -> dict[str, Any]:
    """모델을 올리지 않고 지금 상태만 알려 준다."""
    providers: list[str] = []
    if _rembg_session is not None:
        try:
            providers = list(_rembg_session.inner_session.get_providers())
        except Exception:
            providers = []
    else:
        try:
            import onnxruntime as ort

            providers = list(ort.get_available_providers())
        except Exception:
            providers = []
    return {
        "device": _gdino_device,
        "detector": DETECTOR_ID,
        "detector_loaded": _gdino_model is not None,
        "matting_model": MATTING_MODEL,
        "matting_loaded": _rembg_session is not None,
        "matting_providers": providers,
    }


def load_oriented_rgb(image_path: Path) -> Image.Image:
    with Image.open(image_path) as img:
        return ImageOps.exif_transpose(img).convert("RGB")


def load_image_bytes(data: bytes) -> Image.Image:
    """업로드한 바이트를 EXIF 방향까지 바로잡은 RGB로 읽는다. 이미지가 아니면 InvalidImageError."""
    try:
        with Image.open(io.BytesIO(data)) as img:
            return ImageOps.exif_transpose(img).convert("RGB")
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as exc:
        raise InvalidImageError(str(exc)) from exc


def normalize_prompt(prompt: str | None) -> str:
    """Grounding DINO는 소문자 구절을 ' . '로 나눈 형식을 기대한다."""
    if not prompt or not prompt.strip():
        return DEFAULT_PROMPT
    parts = [p.strip().lower() for p in prompt.replace(",", ".").split(".") if p.strip()]
    return " . ".join(parts) + " ." if parts else DEFAULT_PROMPT


def _box_area(box: list[float]) -> float:
    return max(0.0, box[2] - box[0]) * max(0.0, box[3] - box[1])


def _intersection_area(a: list[float], b: list[float]) -> float:
    x1 = max(a[0], b[0])
    y1 = max(a[1], b[1])
    x2 = min(a[2], b[2])
    y2 = min(a[3], b[3])
    return max(0.0, x2 - x1) * max(0.0, y2 - y1)


def _suppress_container_boxes(
    boxes: list[list[float]],
    scores: list[float],
    labels: list[str],
    contain_ratio: float = 0.78,
) -> tuple[list[list[float]], list[float], list[str]]:
    keep = [True] * len(boxes)
    areas = [_box_area(b) for b in boxes]
    for i, big_box in enumerate(boxes):
        if areas[i] <= 0:
            keep[i] = False
            continue
        children = 0
        for j, small_box in enumerate(boxes):
            if i == j or areas[j] <= 0 or areas[j] >= areas[i] * 0.75:
                continue
            if _intersection_area(big_box, small_box) / areas[j] >= contain_ratio:
                children += 1
        if children >= 2:
            keep[i] = False
    return (
        [b for b, k in zip(boxes, keep) if k],
        [s for s, k in zip(scores, keep) if k],
        [l for l, k in zip(labels, keep) if k],
    )


def detect_boxes(
    image: Image.Image,
    prompt: str = DEFAULT_PROMPT,
    box_threshold: float = 0.28,
    text_threshold: float = 0.25,
    nms_iou: float = 0.45,
) -> list[tuple[list[int], float, str]]:
    processor, model = _get_gdino()
    with _infer_lock:
        inputs = processor(images=image, text=prompt, return_tensors="pt").to(_gdino_device)
        with torch.no_grad():
            outputs = model(**inputs)

        results = processor.post_process_grounded_object_detection(
            outputs,
            inputs.input_ids,
            threshold=box_threshold,
            text_threshold=text_threshold,
            target_sizes=[image.size[::-1]],
        )[0]

    raw_boxes = results["boxes"].cpu().tolist()
    raw_scores = results["scores"].cpu().tolist()
    raw_labels = results.get("text_labels") or [str(x) for x in results["labels"]]

    img_w, img_h = image.size
    img_area = float(img_w * img_h)

    valid_boxes: list[list[float]] = []
    valid_scores: list[float] = []
    valid_labels: list[str] = []

    for b, s, l in zip(raw_boxes, raw_scores, raw_labels):
        x1 = max(0.0, min(float(img_w), b[0]))
        y1 = max(0.0, min(float(img_h), b[1]))
        x2 = max(0.0, min(float(img_w), b[2]))
        y2 = max(0.0, min(float(img_h), b[3]))
        ratio = _box_area([x1, y1, x2, y2]) / img_area
        if 0.003 <= ratio <= 0.78:
            valid_boxes.append([x1, y1, x2, y2])
            valid_scores.append(float(s))
            valid_labels.append(str(l))

    if not valid_boxes:
        return []

    keep_idx = nms(
        torch.tensor(valid_boxes, dtype=torch.float32),
        torch.tensor(valid_scores, dtype=torch.float32),
        nms_iou,
    ).tolist()

    kept_boxes, kept_scores, kept_labels = _suppress_container_boxes(
        [valid_boxes[i] for i in keep_idx],
        [valid_scores[i] for i in keep_idx],
        [valid_labels[i] for i in keep_idx],
    )

    items = [
        ([int(round(v)) for v in b], s, l)
        for b, s, l in zip(kept_boxes, kept_scores, kept_labels)
    ]
    items.sort(key=lambda item: (item[0][1] // 250, item[0][0]))
    return items


def clamp_box(box: list[int], width: int, height: int) -> list[int] | None:
    """박스를 사진 안으로 자른다. 남는 영역이 없으면 None."""
    x1 = max(0, min(width, box[0]))
    y1 = max(0, min(height, box[1]))
    x2 = max(0, min(width, box[2]))
    y2 = max(0, min(height, box[3]))
    if x2 - x1 < 1 or y2 - y1 < 1:
        return None
    return [x1, y1, x2, y2]


def crop_raw_only(
    image: Image.Image,
    box: list[int],
    raw_out: Path,
    pad_ratio: float = 0.04,
) -> None:
    """Save padded raw crop without running rembg (fast default path)."""
    w, h = image.size
    bw = max(1, box[2] - box[0])
    bh = max(1, box[3] - box[1])
    pad_x = int(round(bw * pad_ratio))
    pad_y = int(round(bh * pad_ratio))

    x1 = max(0, box[0] - pad_x)
    y1 = max(0, box[1] - pad_y)
    x2 = min(w, box[2] + pad_x)
    y2 = min(h, box[3] + pad_y)

    crop = image.crop((x1, y1, x2, y2))
    raw_out.parent.mkdir(parents=True, exist_ok=True)
    crop.save(raw_out, format="JPEG", quality=95)


def matting_rgba(image: Image.Image) -> Image.Image:
    """배경을 지운 RGBA 이미지를 돌려준다."""
    from rembg import remove

    global _rembg_session
    session = _get_rembg_session()
    rgb = image.convert("RGB")
    with _infer_lock:
        try:
            return remove(rgb, session=session).convert("RGBA")
        except Exception:
            if not _matting_on_gpu(session):
                raise
            # GPU 메모리가 모자라면 CPU로 바꿔 한 번 더 한다. 이후로도 CPU를 쓴다.
            with _load_lock:
                _rembg_session = session = _new_matting_session(force_cpu=True)
            return remove(rgb, session=session).convert("RGBA")


def on_white(rgba: Image.Image) -> Image.Image:
    white_bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
    return Image.alpha_composite(white_bg, rgba).convert("RGB")


def generate_white_matting(raw_path: Path, white_out: Path) -> None:
    """Lazily generate white-background BiRefNet crop for a single item on demand."""
    with Image.open(raw_path) as src:
        crop = src.convert("RGB")
    white_out.parent.mkdir(parents=True, exist_ok=True)
    on_white(matting_rgba(crop)).save(white_out, format="JPEG", quality=92)
