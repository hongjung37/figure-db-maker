import React, { useRef, useState } from "react";
import type { FigureItem } from "../types";

export type CanvasMode = "select" | "add" | "recrop";

interface Props {
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  items: FigureItem[];
  selectedId: string | null;
  mode: CanvasMode;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onDrawComplete: (box: [number, number, number, number]) => void;
}

export const BboxCanvas: React.FC<Props> = ({
  imageUrl,
  imageWidth,
  imageHeight,
  items,
  selectedId,
  mode,
  onSelect,
  onDelete,
  onDrawComplete,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragEnd, setDragEnd] = useState<{ x: number; y: number } | null>(null);

  const isDrawingMode = mode === "add" || (mode === "recrop" && Boolean(selectedId));

  const getRelativePoint = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    return { x, y, w: rect.width, h: rect.height };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDrawingMode) return;
    const pt = getRelativePoint(e);
    if (!pt) return;
    setDragStart({ x: pt.x, y: pt.y });
    setDragEnd({ x: pt.x, y: pt.y });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDrawingMode || !dragStart) return;
    const pt = getRelativePoint(e);
    if (pt) setDragEnd({ x: pt.x, y: pt.y });
  };

  const handleMouseUp = () => {
    if (!isDrawingMode || !dragStart || !dragEnd || !wrapRef.current) {
      setDragStart(null);
      setDragEnd(null);
      return;
    }
    const rect = wrapRef.current.getBoundingClientRect();
    const x1Px = Math.min(dragStart.x, dragEnd.x);
    const y1Px = Math.min(dragStart.y, dragEnd.y);
    const x2Px = Math.max(dragStart.x, dragEnd.x);
    const y2Px = Math.max(dragStart.y, dragEnd.y);

    setDragStart(null);
    setDragEnd(null);

    if (x2Px - x1Px < 16 || y2Px - y1Px < 16) return;

    const scaleX = imageWidth / rect.width;
    const scaleY = imageHeight / rect.height;
    const box: [number, number, number, number] = [
      Math.round(x1Px * scaleX),
      Math.round(y1Px * scaleY),
      Math.round(x2Px * scaleX),
      Math.round(y2Px * scaleY),
    ];
    onDrawComplete(box);
  };

  const draftRect =
    dragStart && dragEnd
      ? {
          left: Math.min(dragStart.x, dragEnd.x),
          top: Math.min(dragStart.y, dragEnd.y),
          width: Math.abs(dragEnd.x - dragStart.x),
          height: Math.abs(dragEnd.y - dragStart.y),
        }
      : null;

  return (
    <div
      ref={wrapRef}
      className="canvas-wrap"
      style={{ cursor: isDrawingMode ? "crosshair" : "default" }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      <img src={imageUrl} alt="진열장 사진" draggable={false} />
      {items.map((item, idx) => {
        const [x1, y1, x2, y2] = item.box;
        const left = `${(x1 / imageWidth) * 100}%`;
        const top = `${(y1 / imageHeight) * 100}%`;
        const width = `${((x2 - x1) / imageWidth) * 100}%`;
        const height = `${((y2 - y1) / imageHeight) * 100}%`;
        const isSelected = item.id === selectedId;
        const tagText = item.character_name
          ? `#${idx + 1} ${item.character_name}`
          : `#${idx + 1} (${Math.round(item.detect_score * 100)}%)`;

        return (
          <div
            key={item.id}
            className={`bbox-box ${item.status_state} ${isSelected ? "selected" : ""}`}
            style={{
              left,
              top,
              width,
              height,
              pointerEvents: isDrawingMode ? "none" : "auto",
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(item.id);
            }}
          >
            <span className="bbox-tag">{tagText}</span>
            {!isDrawingMode && (
              <button
                type="button"
                className="bbox-delete-x"
                title="오탐 박스 삭제"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(item.id);
                }}
              >
                ×
              </button>
            )}
          </div>
        );
      })}

      {draftRect && (
        <div
          style={{
            position: "absolute",
            left: draftRect.left,
            top: draftRect.top,
            width: draftRect.width,
            height: draftRect.height,
            border: "2px dashed #38bdf8",
            background: "rgba(56, 189, 248, 0.16)",
            pointerEvents: "none",
          }}
        />
      )}
    </div>
  );
};
