import React, { useMemo, useState } from "react";
import { Download, ExternalLink, MapPin, Send, Trash2 } from "lucide-react";
import { api } from "../api";
import {
  ITEM_TYPES,
  type FigureItem,
  type NotionExportResult,
  type Scene,
  type SettingsStatus,
} from "../types";

interface Props {
  scenes: Scene[];
  items: FigureItem[];
  settings: SettingsStatus | null;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  /** 확정한 피규어는 지우기 전에 묻는다 (App이 맡는다) */
  onDeleteItem: (itemId: string) => void;
}

export const DashboardView: React.FC<Props> = ({
  scenes,
  items,
  settings,
  onRefresh,
  onError,
  onDeleteItem,
}) => {
  const [filterType, setFilterType] = useState<string>("ALL");
  const [filterStatus, setFilterStatus] = useState<string>("confirmed");
  const [query, setQuery] = useState<string>("");
  const [mapSceneId, setMapSceneId] = useState<string>("");
  const [selectedMapItemId, setSelectedMapItemId] = useState<string | null>(null);

  const [showNotionModal, setShowNotionModal] = useState(false);
  const [notionToken, setNotionToken] = useState("");
  const [notionDbId, setNotionDbId] = useState("");
  const [includeExported, setIncludeExported] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [includeSimilar, setIncludeSimilar] = useState(false);
  const [exportResult, setExportResult] = useState<NotionExportResult | null>(null);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (filterStatus === "confirmed" && it.status_state !== "confirmed") return false;
      if (filterType !== "ALL" && it.item_type !== filterType) return false;
      if (!q) return true;
      return (
        it.character_name.toLowerCase().includes(q) ||
        it.series_name.toLowerCase().includes(q) ||
        it.product_title.toLowerCase().includes(q)
      );
    });
  }, [items, filterStatus, filterType, query]);

  const totalSpend = useMemo(
    () =>
      items
        .filter((i) => i.status_state === "confirmed" && i.collection_status !== "판매")
        .reduce((acc, i) => acc + (i.purchase_price || 0), 0),
    [items]
  );

  const confirmedCount = useMemo(
    () => items.filter((i) => i.status_state === "confirmed").length,
    [items]
  );

  const exportedCount = useMemo(
    () => items.filter((i) => Boolean(i.notion_page_id)).length,
    [items]
  );

  const activeMapScene = useMemo(
    () => scenes.find((s) => s.id === mapSceneId) || scenes[0] || null,
    [scenes, mapSceneId]
  );

  const selectedMapItem = useMemo(
    () => activeMapScene?.items.find((i) => i.id === selectedMapItemId) || null,
    [activeMapScene, selectedMapItemId]
  );

  const handleInlineUpdate = async (itemId: string, patch: Partial<FigureItem>) => {
    try {
      await api.updateItem(itemId, patch);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleNotionExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setExporting(true);
    setExportResult(null);
    try {
      const targetIds = filteredItems.map((i) => i.id);
      const res = await api.exportNotion({
        item_ids: targetIds,
        notion_token: notionToken.trim() || undefined,
        database_id: notionDbId.trim() || undefined,
        include_already_exported: includeExported,
        include_similar: includeSimilar,
      });
      setExportResult(res);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="label">확정 컬렉션 수</div>
          <div className="val">
            {confirmedCount}{" "}
            <span style={{ fontSize: "0.85rem", color: "var(--muted)" }}>
              / 전체 {items.length}
            </span>
          </div>
        </div>
        <div className="kpi-card">
          <div className="label">누적 구매액 (판매 제외)</div>
          <div className="val">{totalSpend.toLocaleString("ko-KR")}원</div>
        </div>
        <div className="kpi-card">
          <div className="label">등록된 진열장 칸</div>
          <div className="val">{scenes.length}칸</div>
        </div>
        <div className="kpi-card">
          <div className="label">Notion 내보내기 완료</div>
          <div className="val">{exportedCount}건</div>
        </div>
      </div>

      {activeMapScene && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="toolbar" style={{ justifyContent: "space-between", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <MapPin size={16} color="#6c8cff" />
              <strong>진열장 맵 뷰</strong>
              <select
                className="select"
                value={activeMapScene.id}
                onChange={(e) => {
                  setMapSceneId(e.target.value);
                  setSelectedMapItemId(null);
                }}
              >
                {scenes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shelf_location ? `[위치 ${s.shelf_location}] ` : ""}
                    {s.filename} ({s.items.length}개)
                  </option>
                ))}
              </select>
            </div>
            <span style={{ fontSize: "0.82rem", color: "var(--muted)" }}>
              사진 위 피규어를 클릭하면 상세 정보를 확인할 수 있습니다.
            </span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1.3fr) minmax(280px, 0.9fr)",
              gap: 16,
              alignItems: "start",
            }}
          >
            <div className="canvas-wrap">
              <img src={activeMapScene.image_url} alt={activeMapScene.filename} />
              {activeMapScene.items.map((it, idx) => {
                const [x1, y1, x2, y2] = it.box;
                return (
                  <div
                    key={it.id}
                    className={`bbox-box ${it.status_state} ${
                      selectedMapItemId === it.id ? "selected" : ""
                    }`}
                    style={{
                      left: `${(x1 / activeMapScene.width) * 100}%`,
                      top: `${(y1 / activeMapScene.height) * 100}%`,
                      width: `${((x2 - x1) / activeMapScene.width) * 100}%`,
                      height: `${((y2 - y1) / activeMapScene.height) * 100}%`,
                    }}
                    onClick={() => setSelectedMapItemId(it.id)}
                  >
                    <span className="bbox-tag">
                      {it.character_name || `#${idx + 1}`}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="card" style={{ background: "var(--bg)" }}>
              {selectedMapItem ? (
                <div>
                  <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                    <img
                      src={
                        selectedMapItem.thumbnail_url ||
                        selectedMapItem.white_crop_url ||
                        selectedMapItem.raw_crop_url
                      }
                      alt={selectedMapItem.character_name}
                      style={{
                        width: 78,
                        height: 78,
                        objectFit: "contain",
                        borderRadius: 8,
                        background: "#fff",
                      }}
                    />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "1.05rem" }}>
                        {selectedMapItem.character_name || "미확정"}
                      </div>
                      <div style={{ color: "var(--muted)", fontSize: "0.84rem" }}>
                        {selectedMapItem.series_name || "작품 미지정"} ·{" "}
                        {selectedMapItem.item_type}
                      </div>
                      <div style={{ color: "var(--muted)", fontSize: "0.82rem", marginTop: 4 }}>
                        {selectedMapItem.purchase_price
                          ? `${selectedMapItem.purchase_price.toLocaleString("ko-KR")}원`
                          : "가격 미입력"}
                        {selectedMapItem.shelf_location !== null
                          ? ` · 위치 ${selectedMapItem.shelf_location}`
                          : ""}
                      </div>
                    </div>
                  </div>
                  {selectedMapItem.product_title && (
                    <div style={{ marginTop: 10, fontSize: "0.84rem", color: "var(--muted)" }}>
                      {selectedMapItem.product_title}
                    </div>
                  )}
                  {selectedMapItem.reference_url && (
                    <a
                      href={selectedMapItem.reference_url}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-sm"
                      style={{ marginTop: 10, textDecoration: "none" }}
                    >
                      상품 페이지 열기 <ExternalLink size={13} />
                    </a>
                  )}
                </div>
              ) : (
                <div style={{ color: "var(--muted)", fontSize: "0.88rem", padding: 12 }}>
                  사진 위 피규어 박스를 클릭하면 여기에 상세 카드가 표시됩니다.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="toolbar" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <div className="toolbar">
            <input
              className="input"
              placeholder="캐릭터·작품·제품명 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="select"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="confirmed">확정 항목만</option>
              <option value="ALL">미확정 포함 전체</option>
            </select>
            <select
              className="select"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
            >
              <option value="ALL">전체 종류</option>
              {ITEM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="toolbar">
            <a
              className="btn btn-sm"
              href="/api/export/csv?status_state=confirmed"
              style={{ textDecoration: "none" }}
            >
              <Download size={14} /> CSV
            </a>
            <a
              className="btn btn-sm"
              href="/api/export/json?status_state=confirmed"
              style={{ textDecoration: "none" }}
            >
              <Download size={14} /> JSON
            </a>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setExportResult(null);
                setShowNotionModal(true);
              }}
            >
              <Send size={14} /> Notion 내보내기 ({filteredItems.length}건)
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>이미지</th>
                <th>유형 (캐릭터)</th>
                <th>종류</th>
                <th>관련 작품</th>
                <th>구매연도</th>
                <th>산 가격</th>
                <th>위치</th>
                <th>Notion</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((it) => (
                <tr key={it.id}>
                  <td>
                    <img
                      src={it.thumbnail_url || it.white_crop_url || it.raw_crop_url}
                      alt={it.character_name}
                      style={{
                        width: 48,
                        height: 48,
                        objectFit: "contain",
                        background: "#fff",
                        borderRadius: 6,
                      }}
                    />
                  </td>
                  <td>
                    <input
                      className="input"
                      style={{ width: 120 }}
                      defaultValue={it.character_name}
                      onBlur={(e) => {
                        if (e.target.value !== it.character_name) {
                          handleInlineUpdate(it.id, { character_name: e.target.value });
                        }
                      }}
                    />
                  </td>
                  <td>
                    <select
                      className="select"
                      value={it.item_type}
                      onChange={(e) => handleInlineUpdate(it.id, { item_type: e.target.value })}
                    >
                      {ITEM_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      className="input"
                      style={{ width: 150 }}
                      defaultValue={it.series_name}
                      onBlur={(e) => {
                        if (e.target.value !== it.series_name) {
                          handleInlineUpdate(it.id, { series_name: e.target.value });
                        }
                      }}
                    />
                  </td>
                  <td>
                    <input
                      className="input"
                      style={{ width: 82 }}
                      defaultValue={it.purchase_year}
                      placeholder="2025"
                      onBlur={(e) => {
                        if (e.target.value !== it.purchase_year) {
                          handleInlineUpdate(it.id, { purchase_year: e.target.value });
                        }
                      }}
                    />
                  </td>
                  <td>
                    <input
                      className="input"
                      type="number"
                      style={{ width: 95 }}
                      defaultValue={it.purchase_price ?? ""}
                      onBlur={(e) => {
                        const v = e.target.value ? Number(e.target.value) : null;
                        if (v !== it.purchase_price) {
                          handleInlineUpdate(it.id, { purchase_price: v });
                        }
                      }}
                    />
                  </td>
                  <td>
                    <input
                      className="input"
                      type="number"
                      style={{ width: 65 }}
                      defaultValue={it.shelf_location ?? ""}
                      onBlur={(e) => {
                        const v = e.target.value ? Number(e.target.value) : null;
                        if (v !== it.shelf_location) {
                          handleInlineUpdate(it.id, { shelf_location: v });
                        }
                      }}
                    />
                  </td>
                  <td>
                    {it.notion_page_id ? (
                      <span className="pill ok">완료</span>
                    ) : (
                      <span className="pill">대기</span>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => onDeleteItem(it.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
              {filteredItems.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ textAlign: "center", color: "var(--muted)", padding: 28 }}>
                    표시할 항목이 없습니다. 진열장 스캔 탭에서 피규어를 확정해 보세요.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showNotionModal && (
        <div className="modal-backdrop" onClick={() => setShowNotionModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Notion DB로 내보내기</h3>
            <p style={{ fontSize: "0.85rem", color: "var(--muted)" }}>
              현재 필터된 <strong>{filteredItems.length}건</strong>을 Notion Database로 전송합니다.
              `.env`에 이미 설정되어 있다면 아래 입력란은 비워두어도 됩니다.
            </p>
            <form onSubmit={handleNotionExport} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="field">
                <label>
                  Notion Integration Token{" "}
                  {settings?.notion_configured ? "(현재 .env 설정됨)" : "(미설정)"}
                </label>
                <input
                  className="input"
                  type="password"
                  placeholder="secret_..."
                  value={notionToken}
                  onChange={(e) => setNotionToken(e.target.value)}
                />
              </div>
              <div className="field">
                <label>
                  Notion Database ID{" "}
                  {settings?.notion_database_id_configured ? "(현재 .env 설정됨)" : "(미설정)"}
                </label>
                <input
                  className="input"
                  placeholder="dd001a7095ec4f15800069897a8ece0e"
                  value={notionDbId}
                  onChange={(e) => setNotionDbId(e.target.value)}
                />
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.84rem" }}>
                <input
                  type="checkbox"
                  checked={includeExported}
                  onChange={(e) => setIncludeExported(e.target.checked)}
                />
                이미 Notion에 내보낸 항목도 다시 생성
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.84rem" }}>
                <input
                  type="checkbox"
                  checked={includeSimilar}
                  onChange={(e) => setIncludeSimilar(e.target.checked)}
                />
                Notion에 비슷한 행이 있어도 새로 생성
              </label>

              {exportResult && (
                <div
                  style={{
                    background: "var(--bg)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    padding: 10,
                    fontSize: "0.84rem",
                  }}
                >
                  <div>
                    성공: <strong>{exportResult.exported.length}건</strong> · 건너뜀:{" "}
                    {exportResult.skipped.length}건 · 오류: {exportResult.errors.length}건
                  </div>
                  {exportResult.skipped.some((s) => s.reason === "similar_exists") && (
                    <div style={{ marginTop: 6, maxHeight: 160, overflowY: "auto" }}>
                      비슷한 행이 이미 있어 만들지 않았습니다.
                      <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                        {exportResult.skipped
                          .filter((s) => s.reason === "similar_exists")
                          .map((s) => (
                            <li key={s.item_id}>
                              {s.title} →{" "}
                              <a href={s.notion_url} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>
                                {s.notion_title}
                              </a>
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}
                  {exportResult.warnings.map((w) => (
                    <div key={w} style={{ marginTop: 6 }}>
                      {w}
                    </div>
                  ))}
                  {exportResult.errors.length > 0 && (
                    <div style={{ color: "#fca5a5", marginTop: 6 }}>
                      {exportResult.errors[0].error}
                    </div>
                  )}
                </div>
              )}

              <div className="toolbar" style={{ justifyContent: "flex-end", marginTop: 8 }}>
                <button type="button" className="btn" onClick={() => setShowNotionModal(false)}>
                  닫기
                </button>
                <button type="submit" className="btn btn-primary" disabled={exporting}>
                  {exporting ? "전송 중..." : "Notion에 전송"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
