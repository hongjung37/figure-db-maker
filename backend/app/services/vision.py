"""Local vision pipeline: EXIF transpose, Grounding DINO detection, and BiRefNet matting."""

from __future__ import annotations

import threading
from pathlib import Path

import torch
from PIL import Image, ImageOps
from torchvision.ops import nms

DEFAULT_PROMPT = "anime figure . figurine . nendoroid . doll ."

_lock = threading.Lock()
_gdino_processor = None
_gdino_model = None
_gdino_device = "cuda" if torch.cuda.is_available() else "cpu"
_rembg_session = None


def _get_gdino():
    global _gdino_processor, _gdino_model
    with _lock:
        if _gdino_model is None:
            from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor

            model_id = "IDEA-Research/grounding-dino-base"
            _gdino_processor = AutoProcessor.from_pretrained(model_id)
            _gdino_model = AutoModelForZeroShotObjectDetection.from_pretrained(
                model_id
            ).to(_gdino_device)
            _gdino_model.eval()
    return _gdino_processor, _gdino_model


def _get_rembg_session():
    global _rembg_session
    with _lock:
        if _rembg_session is None:
            from rembg import new_session

            _rembg_session = new_session("birefnet-general-lite")
    return _rembg_session


def load_oriented_rgb(image_bytes_or_path: Path) -> Image.Image:
    with Image.open(image_bytes_or_path) as img:
        return ImageOps.exif_transpose(img).convert("RGB")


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


def generate_white_matting(raw_path: Path, white_out: Path) -> None:
    """Lazily generate white-background BiRefNet crop for a single item on demand."""
    from rembg import remove

    session = _get_rembg_session()
    with Image.open(raw_path) as src:
        crop = src.convert("RGB")
    with _lock:
        rgba = remove(crop, session=session).convert("RGBA")
    white_out.parent.mkdir(parents=True, exist_ok=True)
    white_bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
    Image.alpha_composite(white_bg, rgba).convert("RGB").save(
        white_out, format="JPEG", quality=92
    )


def crop_and_matting(
    image: Image.Image,
    box: list[int],
    raw_out: Path,
    white_out: Path,
    pad_ratio: float = 0.04,
) -> None:
    """Save padded raw crop and white-background rembg crop for a given [x1, y1, x2, y2] box."""
    crop_raw_only(image, box, raw_out, pad_ratio=pad_ratio)
    generate_white_matting(raw_out, white_out)
