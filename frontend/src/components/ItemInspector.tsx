import React, { useEffect, useState } from "react";
import { Check, Crop, ExternalLink, Search, Sparkles, Trash2 } from "lucide-react";
import {
  COLLECTION_STATUSES,
  GENRES,
  ITEM_TYPES,
  MAJOR_CATEGORIES,
  PURCHASE_YEARS,
  SELECTION_FLAGS,
  type CropVariant,
  type FigureItem,
  type SearchCandidate,
  type SearchProviderName,
} from "../types";

interface Props {
  item: FigureItem | null;
  busy: boolean;
  onSearch: (itemId: string, provider: SearchProviderName, variant: CropVariant) => void;
  onSave: (itemId: string, updates: Partial<FigureItem>) => void;
  onDelete: (itemId: string) => void;
  onStartRecrop: () => void;
}

export const ItemInspector: React.FC<Props> = ({
  item,
  busy,
  onSearch,
  onSave,
  onDelete,
  onStartRecrop,
}) => {
  const [variant, setVariant] = useState<CropVariant>("raw");
  const [form, setForm] = useState({
    character_name: "",
    product_title: "",
    major_category: "피규어",
    item_type: "기타",
    genre: "애니",
    series_name: "",
    collection_status: "보유",
    selection_flag: "필요",
    purchase_year: "",
    purchase_price: "",
    shelf_location: "",
    reference_url: "",
    thumbnail_url: "",
  });

  useEffect(() => {
    if (!item) return;
    setForm({
      character_name: item.character_name || "",
      product_title: item.product_title || "",
      major_category: item.major_category || "피규어",
      item_type: item.item_type || "기타",
      genre: item.genre || "애니",
      series_name: item.series_name || "",
      collection_status: item.collection_status || "보유",
      selection_flag: item.selection_flag || "필요",
      purchase_year: item.purchase_year || "",
      purchase_price:
        item.purchase_price !== null && item.purchase_price !== undefined
          ? String(item.purchase_price)
          : "",
      shelf_location:
        item.shelf_location !== null && item.shelf_location !== undefined
          ? String(item.shelf_location)
          : "",
      reference_url: item.reference_url || "",
      thumbnail_url: item.thumbnail_url || "",
    });
  }, [item]);

  if (!item) {
    return (
      <div className="card" style={{ color: "var(--muted)", textAlign: "center", padding: 36 }}>
        왼쪽 사진에서 피규어 박스를 클릭하거나 새 박스를 드래그해 추가하세요.
      </div>
    );
  }

  const applyCandidate = (cand: SearchCandidate) => {
    const nextUpdates: Partial<FigureItem> = {
      status_state: "confirmed",
      character_name: cand.character_ko || form.character_name || cand.title.slice(0, 40),
      product_title: cand.title,
      item_type: cand.inferred_type || form.item_type,
      series_name: cand.series_ko || form.series_name,
      reference_url: cand.url || form.reference_url,
      thumbnail_url: cand.thumbnail || form.thumbnail_url,
    };
    onSave(item.id, nextUpdates);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(item.id, {
      status_state: "confirmed",
      character_name: form.character_name.trim(),
      product_title: form.product_title.trim(),
      major_category: form.major_category,
      item_type: form.item_type,
      genre: form.genre,
      series_name: form.series_name.trim(),
      collection_status: form.collection_status,
      selection_flag: form.selection_flag,
      purchase_year: form.purchase_year,
      purchase_price: form.purchase_price ? Number(form.purchase_price) : null,
      shelf_location: form.shelf_location ? Number(form.shelf_location) : null,
      reference_url: form.reference_url.trim(),
      thumbnail_url: form.thumbnail_url.trim(),
    });
  };

  return (
    <div className="card">
      <div className="toolbar" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <strong>선택 피규어 검수</strong>
          <span className="pill">{item.status_state}</span>
        </div>
        <div className="toolbar">
          <button
            type="button"
            className="btn btn-sm"
            onClick={onStartRecrop}
            disabled={busy}
            title="커스텀 바디/머리만 다시 드래그해 크롭"
          >
            <Crop size={14} /> 영역 재지정
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => onDelete(item.id)}
            disabled={busy}
          >
            <Trash2 size={14} /> 삭제
          </button>
        </div>
      </div>

      {item.white_crop_url ? (
        <div className="crop-pair">
          <div className="crop-card">
            <img src={item.raw_crop_url} alt="원본 크롭" />
            <span>원본 크롭</span>
          </div>
          <div className="crop-card">
            <img
              src={item.white_crop_url}
              alt="누끼 흰배경"
              style={{ background: "#fff" }}
            />
            <span>누끼(BiRefNet)</span>
          </div>
        </div>
      ) : (
        <div className="crop-card">
          <img src={item.raw_crop_url} alt="원본 크롭" style={{ height: 190 }} />
          <span>원본 크롭 (누끼 미생성 — 필요 시 아래에서 선택 가능)</span>
        </div>
      )}

      <div
        className="toolbar"
        style={{ marginTop: 12, justifyContent: "space-between", background: "var(--bg)", padding: 10, borderRadius: 8 }}
      >
        <select
          className="select"
          value={variant}
          onChange={(e) => setVariant(e.target.value as CropVariant)}
          disabled={busy}
        >
          <option value="raw">원본 크롭으로 검색 (기본)</option>
          <option value="white">누끼 생성 후 검색</option>
        </select>

        <div className="toolbar">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={() => onSearch(item.id, "gemini", variant)}
          >
            <Sparkles size={14} /> Gemini 식별
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={() => onSearch(item.id, "serpapi", variant)}
          >
            <Search size={14} /> Lens 정밀 재검색
          </button>
        </div>
      </div>

      {item.candidates.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: "0.82rem", color: "var(--muted)", fontWeight: 600 }}>
            식별 후보 Top {item.candidates.length} (클릭해 바로 확정)
          </div>
          <div className="cand-list">
            {item.candidates.map((cand, idx) => (
              <div key={`${cand.url}-${idx}`} className="cand-item">
                {cand.thumbnail && (
                  <img
                    className="cand-thumb"
                    src={cand.thumbnail}
                    alt={cand.title}
                    referrerPolicy="no-referrer"
                  />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: "0.86rem", fontWeight: 600, wordBreak: "break-word" }}>
                    {cand.title}
                  </div>
                  <div style={{ fontSize: "0.76rem", color: "var(--muted)", marginTop: 2 }}>
                    {cand.character_ko && `${cand.character_ko} · `}
                    {cand.series_ko && `${cand.series_ko} · `}
                    {cand.inferred_type} · {cand.source_domain}
                    {cand.url && (
                      <>
                        {" · "}
                        <a
                          href={cand.url}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: "var(--accent)", textDecoration: "none" }}
                        >
                          링크 <ExternalLink size={11} style={{ verticalAlign: "middle" }} />
                        </a>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-success btn-sm"
                  disabled={busy}
                  onClick={() => applyCandidate(cand)}
                >
                  <Check size={14} /> 적용
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="form-grid">
        <div className="field">
          <label>유형 (노션 제목 / 캐릭터명)</label>
          <input
            className="input"
            value={form.character_name}
            placeholder="예: 록시, 일레이나"
            onChange={(e) => setForm({ ...form, character_name: e.target.value })}
          />
        </div>
        <div className="field">
          <label>관련 작품 (노션 ANIME 매칭용)</label>
          <input
            className="input"
            value={form.series_name}
            placeholder="예: 마녀의 여행"
            onChange={(e) => setForm({ ...form, series_name: e.target.value })}
          />
        </div>

        <div className="field full">
          <label>제품 풀네임 (참고 메모)</label>
          <input
            className="input"
            value={form.product_title}
            placeholder="예: 굿스마일 넨도로이드 1548 일레이나"
            onChange={(e) => setForm({ ...form, product_title: e.target.value })}
          />
        </div>

        <div className="field">
          <label>대분류</label>
          <select
            className="select"
            value={form.major_category}
            onChange={(e) => setForm({ ...form, major_category: e.target.value })}
          >
            {MAJOR_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>종류</label>
          <select
            className="select"
            value={form.item_type}
            onChange={(e) => setForm({ ...form, item_type: e.target.value })}
          >
            {ITEM_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>장르</label>
          <select
            className="select"
            value={form.genre}
            onChange={(e) => setForm({ ...form, genre: e.target.value })}
          >
            {GENRES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>상태</label>
          <select
            className="select"
            value={form.collection_status}
            onChange={(e) => setForm({ ...form, collection_status: e.target.value })}
          >
            {COLLECTION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>선택</label>
          <select
            className="select"
            value={form.selection_flag}
            onChange={(e) => setForm({ ...form, selection_flag: e.target.value })}
          >
            {SELECTION_FLAGS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>구매연도</label>
          <select
            className="select"
            value={form.purchase_year}
            onChange={(e) => setForm({ ...form, purchase_year: e.target.value })}
          >
            {PURCHASE_YEARS.map((y) => (
              <option key={y || "empty"} value={y}>
                {y || "미지정"}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>산 가격 (원)</label>
          <input
            className="input"
            type="number"
            value={form.purchase_price}
            placeholder="예: 72000"
            onChange={(e) => setForm({ ...form, purchase_price: e.target.value })}
          />
        </div>

        <div className="field">
          <label>위치 (칸 번호)</label>
          <input
            className="input"
            type="number"
            value={form.shelf_location}
            placeholder="예: 2"
            onChange={(e) => setForm({ ...form, shelf_location: e.target.value })}
          />
        </div>

        <div className="field full">
          <label>참고 링크</label>
          <input
            className="input"
            value={form.reference_url}
            placeholder="https://..."
            onChange={(e) => setForm({ ...form, reference_url: e.target.value })}
          />
        </div>

        <div className="field full" style={{ marginTop: 4 }}>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Check size={15} /> 확정 저장 (로컬 DB 반영)
          </button>
        </div>
      </form>
    </div>
  );
};
