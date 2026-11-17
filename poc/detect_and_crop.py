"""Phase 1 PoC: 진열장 1칸 사진에서 피규어 탐지 -> 크롭 -> 배경 제거(누끼) 검증 스크립트."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict, dataclass
from pathlib import Path

import cv2
import numpy as np
import torch
from PIL import Image, ImageOps
from torchvision.ops import nms

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


@dataclass
class Detection:
    index: int
    label: str
    score: float
    box: list[int]  # [x1, y1, x2, y2] in transposed image coordinates
    raw_crop_path: str
    white_crop_path: str | None


def load_oriented_rgb(image_path: Path) -> Image.Image:
    """EXIF 회전 정보를 반영해 정방향 RGB 이미지를 로드한다."""
    with Image.open(image_path) as img:
        oriented = ImageOps.exif_transpose(img)
        return oriented.convert("RGB")


def box_area(box: list[float]) -> float:
    return max(0.0, box[2] - box[0]) * max(0.0, box[3] - box[1])


def intersection_area(a: list[float], b: list[float]) -> float:
    x1 = max(a[0], b[0])
    y1 = max(a[1], b[1])
    x2 = min(a[2], b[2])
    y2 = min(a[3], b[3])
    return max(0.0, x2 - x1) * max(0.0, y2 - y1)


def suppress_container_boxes(
    boxes: list[list[float]],
    scores: list[float],
    labels: list[str],
    contain_ratio: float = 0.78,
) -> tuple[list[list[float]], list[float], list[str]]:
    """여러 개별 피규어를 통째로 감싸는 큰 그룹 박스를 제거한다."""
    keep = [True] * len(boxes)
    areas = [box_area(b) for b in boxes]

    for i, big_box in enumerate(boxes):
        if areas[i] <= 0:
            keep[i] = False
            continue
        contained_children = 0
        for j, small_box in enumerate(boxes):
            if i == j or areas[j] <= 0:
                continue
            if areas[j] >= areas[i] * 0.75:
                continue
            overlap = intersection_area(big_box, small_box)
            if overlap / areas[j] >= contain_ratio:
                contained_children += 1
        if contained_children >= 2:
            keep[i] = False

    return (
        [b for b, k in zip(boxes, keep) if k],
        [s for s, k in zip(scores, keep) if k],
        [l for l, k in zip(labels, keep) if k],
    )


def filter_and_nms(
    boxes: list[list[float]],
    scores: list[float],
    labels: list[str],
    img_w: int,
    img_h: int,
    nms_iou: float,
    min_area_ratio: float = 0.003,
    max_area_ratio: float = 0.75,
) -> list[tuple[list[int], float, str]]:
    """비정상 크기 박스 필터링, NMS 중복 제거, 그룹 박스 억제 후 좌->우 정렬."""
    img_area = float(img_w * img_h)
    valid_boxes: list[list[float]] = []
    valid_scores: list[float] = []
    valid_labels: list[str] = []

    for b, s, l in zip(boxes, scores, labels):
        x1 = max(0.0, min(float(img_w), b[0]))
        y1 = max(0.0, min(float(img_h), b[1]))
        x2 = max(0.0, min(float(img_w), b[2]))
        y2 = max(0.0, min(float(img_h), b[3]))
        ratio = box_area([x1, y1, x2, y2]) / img_area
        if min_area_ratio <= ratio <= max_area_ratio:
            valid_boxes.append([x1, y1, x2, y2])
            valid_scores.append(float(s))
            valid_labels.append(str(l))

    if not valid_boxes:
        return []

    boxes_t = torch.tensor(valid_boxes, dtype=torch.float32)
    scores_t = torch.tensor(valid_scores, dtype=torch.float32)
    keep_idx = nms(boxes_t, scores_t, nms_iou).tolist()

    kept_boxes = [valid_boxes[i] for i in keep_idx]
    kept_scores = [valid_scores[i] for i in keep_idx]
    kept_labels = [valid_labels[i] for i in keep_idx]

    kept_boxes, kept_scores, kept_labels = suppress_container_boxes(
        kept_boxes, kept_scores, kept_labels
    )

    items = [
        ([int(round(v)) for v in b], s, l)
        for b, s, l in zip(kept_boxes, kept_scores, kept_labels)
    ]
    # 위->아래 대략적 줄(y // 200) + 좌->우 정렬
    items.sort(key=lambda item: (item[0][1] // 250, item[0][0]))
    return items


class GroundingDinoDetector:
    def __init__(self, model_id: str = "IDEA-Research/grounding-dino-base"):
        from transformers import AutoModelForZeroShotObjectDetection, AutoProcessor

        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.processor = AutoProcessor.from_pretrained(model_id)
        self.model = AutoModelForZeroShotObjectDetection.from_pretrained(model_id).to(
            self.device
        )
        self.model.eval()

    def detect(
        self,
        image: Image.Image,
        prompt: str,
        box_threshold: float,
        text_threshold: float,
    ) -> tuple[list[list[float]], list[float], list[str]]:
        inputs = self.processor(images=image, text=prompt, return_tensors="pt").to(
            self.device
        )
        with torch.no_grad():
            outputs = self.model(**inputs)

        results = self.processor.post_process_grounded_object_detection(
            outputs,
            inputs.input_ids,
            threshold=box_threshold,
            text_threshold=text_threshold,
            target_sizes=[image.size[::-1]],
        )[0]
        boxes = results["boxes"].cpu().tolist()
        scores = results["scores"].cpu().tolist()
        labels = results.get("text_labels") or [str(x) for x in results["labels"]]
        return boxes, scores, labels


class YoloWorldDetector:
    def __init__(self, weights: str = "yolov8s-worldv2.pt"):
        from ultralytics import YOLOWorld

        self.model = YOLOWorld(weights)
        if torch.cuda.is_available():
            self.model.to("cuda")

    def detect(
        self,
        image: Image.Image,
        classes: list[str],
        conf: float,
    ) -> tuple[list[list[float]], list[float], list[str]]:
        self.model.set_classes(classes)
        res = self.model.predict(image, conf=conf, verbose=False)[0]
        if res.boxes is None or len(res.boxes) == 0:
            return [], [], []
        boxes = res.boxes.xyxy.cpu().tolist()
        scores = res.boxes.conf.cpu().tolist()
        cls_ids = res.boxes.cls.int().cpu().tolist()
        labels = [classes[cid] for cid in cls_ids]
        return boxes, scores, labels


def crop_with_padding(
    image: Image.Image, box: list[int], pad_ratio: float = 0.05
) -> Image.Image:
    w, h = image.size
    bw = box[2] - box[0]
    bh = box[3] - box[1]
    pad_x = int(round(bw * pad_ratio))
    pad_y = int(round(bh * pad_ratio))
    x1 = max(0, box[0] - pad_x)
    y1 = max(0, box[1] - pad_y)
    x2 = min(w, box[2] + pad_x)
    y2 = min(h, box[3] + pad_y)
    return image.crop((x1, y1, x2, y2))


def remove_bg_to_white(crop_img: Image.Image, rembg_session) -> Image.Image:
    from rembg import remove

    rgba = remove(crop_img, session=rembg_session).convert("RGBA")
    white_bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
    composited = Image.alpha_composite(white_bg, rgba).convert("RGB")
    return composited


def draw_annotated(
    image: Image.Image, items: list[tuple[list[int], float, str]]
) -> np.ndarray:
    canvas = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)
    palette = [
        (36, 200, 90),
        (255, 160, 40),
        (70, 130, 255),
        (220, 80, 220),
        (40, 220, 220),
    ]
    for idx, (box, score, label) in enumerate(items, start=1):
        color = palette[(idx - 1) % len(palette)]
        x1, y1, x2, y2 = box
        cv2.rectangle(canvas, (x1, y1), (x2, y2), color, 4)
        text = f"#{idx:02d} {label} ({score:.2f})"
        (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.8, 2)
        ty = max(th + 10, y1)
        cv2.rectangle(canvas, (x1, ty - th - 10), (x1 + tw + 12, ty), color, -1)
        cv2.putText(
            canvas,
            text,
            (x1 + 6, ty - 6),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.8,
            (15, 15, 15),
            2,
            cv2.LINE_AA,
        )
    return canvas


def main() -> None:
    parser = argparse.ArgumentParser(description="Phase 1: Figure Detection & Crop PoC")
    parser.add_argument("--samples-dir", type=Path, default=Path("samples"))
    parser.add_argument("--out-dir", type=Path, default=Path("outputs/phase1"))
    parser.add_argument(
        "--engine",
        choices=["grounding-dino", "yolo-world", "both"],
        default="grounding-dino",
    )
    parser.add_argument(
        "--prompt",
        default="anime figure . figurine . nendoroid . doll .",
        help="Grounding DINO text prompt (dot-separated).",
    )
    parser.add_argument("--box-threshold", type=float, default=0.28)
    parser.add_argument("--text-threshold", type=float, default=0.25)
    parser.add_argument("--yolo-conf", type=float, default=0.15)
    parser.add_argument("--nms-iou", type=float, default=0.45)
    parser.add_argument("--no-rembg", action="store_true")
    parser.add_argument("--rembg-model", default="birefnet-general-lite")
    args = parser.parse_args()

    image_paths = sorted(
        p for p in args.samples_dir.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS
    )
    if not image_paths:
        raise SystemExit(f"No images found in {args.samples_dir}")

    engines: list[str] = (
        ["grounding-dino", "yolo-world"] if args.engine == "both" else [args.engine]
    )

    gdino = GroundingDinoDetector() if "grounding-dino" in engines else None
    yolo = YoloWorldDetector() if "yolo-world" in engines else None

    rembg_session = None
    if not args.no_rembg:
        from rembg import new_session

        rembg_session = new_session(args.rembg_model)

    yolo_classes = [c.strip() for c in args.prompt.split(".") if c.strip()]

    for engine_name in engines:
        print(f"\n=== Running engine: {engine_name} ===")
        for img_path in image_paths:
            image = load_oriented_rgb(img_path)
            img_w, img_h = image.size

            if engine_name == "grounding-dino":
                assert gdino is not None
                boxes, scores, labels = gdino.detect(
                    image, args.prompt, args.box_threshold, args.text_threshold
                )
            else:
                assert yolo is not None
                boxes, scores, labels = yolo.detect(image, yolo_classes, args.yolo_conf)

            filtered = filter_and_nms(boxes, scores, labels, img_w, img_h, args.nms_iou)

            sample_out = args.out_dir / engine_name / img_path.stem
            raw_dir = sample_out / "crops_raw"
            white_dir = sample_out / "crops_white"
            raw_dir.mkdir(parents=True, exist_ok=True)
            if rembg_session is not None:
                white_dir.mkdir(parents=True, exist_ok=True)

            detections: list[Detection] = []
            for idx, (box, score, label) in enumerate(filtered, start=1):
                crop = crop_with_padding(image, box)
                raw_path = raw_dir / f"fig_{idx:02d}.jpg"
                crop.save(raw_path, quality=95)

                white_path_str: str | None = None
                if rembg_session is not None:
                    white_crop = remove_bg_to_white(crop, rembg_session)
                    white_path = white_dir / f"fig_{idx:02d}.jpg"
                    white_crop.save(white_path, quality=92)
                    white_path_str = str(white_path)

                detections.append(
                    Detection(
                        index=idx,
                        label=label,
                        score=round(score, 4),
                        box=box,
                        raw_crop_path=str(raw_path),
                        white_crop_path=white_path_str,
                    )
                )

            annotated_bgr = draw_annotated(image, filtered)
            cv2.imwrite(str(sample_out / "annotated.jpg"), annotated_bgr)

            meta = {
                "source_image": str(img_path),
                "oriented_size": [img_w, img_h],
                "engine": engine_name,
                "count": len(detections),
                "detections": [asdict(d) for d in detections],
            }
            (sample_out / "detections.json").write_text(
                json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            print(f"[{img_path.name}] detected {len(detections)} items -> {sample_out}")


if __name__ == "__main__":
    main()
