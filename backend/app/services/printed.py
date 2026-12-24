"""찾은 박스가 입체 피규어인지, 포스터·잡지·아크릴에 인쇄된 그림인지 가린다.

Grounding DINO는 피규어 뒤에 세워 둔 그림도 피규어로 잡는다. 박스를 하나씩 잘라 작은 시각 언어 모델
(Qwen3-VL-2B)에 물어보고, 답으로 고를 확률을 점수로 쓴다. 외부로 나가는 요청은 없다.

samples 3장과 다른 사진 3장으로 쟀다(2026-12-24).
- 탐지 문턱 0.28의 박스 52개: 그림 14개 중 13개를 잡고, 진짜 38개는 하나도 버리지 않았다.
- 문턱을 0.15로 낮춰 더 모은 박스 41개: 그림 29개 중 25개를 잡고, 진짜 12개는 하나도 버리지 않았다.
문구, 보기 순서, 여백, PRINTED_AT을 모두 이 박스들을 보고 골랐다. 처음 보는 사진으로 따로 검증한 값이 아니다.
보기의 순서를 바꾸면(입체가 A) 작게 잘린 진짜 12개 중 3개를 그림으로 봤다. 문구를 바꾸면 다시 재야 한다.
"""

from __future__ import annotations

import gc
import logging
import os
import threading

import torch
from PIL import Image

MODEL_ID = "Qwen/Qwen3-VL-2B-Instruct"
PRINTED_AT = 0.1  # 이 점수부터 그림으로 본다
PAD = 0.08  # 받침대나 종이 가장자리가 조금 보이게 박스보다 넓게 자른다. 15%와 25%에서는 놓치는 그림이 늘었다
SIDE = 448
BATCH = 8
MIN_FREE_BYTES = int(5.5 * 1024**3)  # 모델 4.3GB와 추론에 쓸 여유

QUESTION = (
    "이 사진에서 가장 크게 보이는 캐릭터는 무엇인가요? 한 글자로만 답하세요.\n"
    "A. 종이나 아크릴에 인쇄된 평면 그림\n"
    "B. 입체 피규어나 인형"
)

log = logging.getLogger("figure_db.printed")
_lock = threading.Lock()
_model = None
_processor = None
_answers: tuple[int, int] = (0, 0)


def enabled() -> bool:
    """FIGURE_DB_PRINTED_CHECK: auto(기본) | off. CPU로는 박스마다 몇 초씩 걸려 GPU가 있을 때만 쓴다."""
    return os.getenv("FIGURE_DB_PRINTED_CHECK", "auto").strip().lower() != "off" and torch.cuda.is_available()


def loaded() -> bool:
    return _model is not None


def _load() -> bool:
    global _model, _processor, _answers
    if _model is not None:
        return True
    torch.cuda.empty_cache()
    if torch.cuda.mem_get_info()[0] < MIN_FREE_BYTES:
        log.warning("VRAM이 모자라 그림 가리기를 건너뜁니다")
        return False
    from transformers import AutoModelForImageTextToText, AutoProcessor

    # 4GB가 넘는 모델을 말없이 내려받지 않는다. 받는 방법은 README에 있다.
    processor = AutoProcessor.from_pretrained(MODEL_ID, local_files_only=True)
    processor.tokenizer.padding_side = "left"
    model = AutoModelForImageTextToText.from_pretrained(
        MODEL_ID, local_files_only=True, dtype=torch.bfloat16
    )
    _answers = tuple(processor.tokenizer.encode(c, add_special_tokens=False)[0] for c in "AB")
    _model, _processor = model.to("cuda").eval(), processor
    return True


def release() -> None:
    """모델을 VRAM에서 내린다. 다음에 필요할 때 다시 올린다(3초쯤)."""
    global _model, _processor
    with _lock:
        if _model is None:
            return
        _model = _processor = None
        gc.collect()
        torch.cuda.empty_cache()


def crop(image: Image.Image, box: list[int]) -> Image.Image:
    x1, y1, x2, y2 = box
    px, py = (x2 - x1) * PAD, (y2 - y1) * PAD
    out = image.crop(
        (
            max(0, int(x1 - px)),
            max(0, int(y1 - py)),
            min(image.width, int(x2 + px)),
            min(image.height, int(y2 + py)),
        )
    )
    out.thumbnail((SIDE, SIDE))
    if min(out.size) < 64:
        out = out.resize((max(64, out.width * 2), max(64, out.height * 2)))
    return out


def _score_batch(crops: list[Image.Image]) -> list[float]:
    inputs = _processor.apply_chat_template(
        [
            [{"role": "user", "content": [{"type": "image", "image": c}, {"type": "text", "text": QUESTION}]}]
            for c in crops
        ],
        tokenize=True,
        add_generation_prompt=True,
        return_dict=True,
        return_tensors="pt",
        processor_kwargs={"padding": True},
    ).to("cuda")
    with torch.no_grad():
        logits = _model(**inputs, logits_to_keep=1).logits[:, -1].float()
    return torch.softmax(logits[:, list(_answers)], dim=1)[:, 0].tolist()


def printed_scores(image: Image.Image, boxes: list[list[int]]) -> list[float] | None:
    """박스마다 0(입체)~1(그림). 쓸 수 없는 상태면 None을 주고, 탐지 결과는 그대로 쓰게 한다."""
    if not enabled():
        return None
    if not boxes:
        return []
    try:
        with _lock:
            if not _load():
                return None
            crops = [crop(image, b) for b in boxes]
            scores: list[float] = []
            for i in range(0, len(crops), BATCH):
                scores.extend(_score_batch(crops[i : i + BATCH]))
        return scores
    except Exception as exc:
        log.warning("그림 가리기를 건너뜁니다: %s", str(exc).splitlines()[0] if str(exc) else type(exc).__name__)
        return None
    finally:
        # 추론에 쓴 여유분을 돌려줘 배경 지우기(onnxruntime)가 쓸 수 있게 한다
        torch.cuda.empty_cache()
