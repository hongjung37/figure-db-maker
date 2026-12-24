import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Camera,
  Database,
  MousePointer,
  PlusSquare,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "./api";
import { BboxCanvas, type CanvasMode } from "./components/BboxCanvas";
import { DashboardView } from "./components/DashboardView";
import { ItemInspector } from "./components/ItemInspector";
import type {
  CropVariant,
  FigureItem,
  Scene,
  SearchProviderName,
  SettingsStatus,
} from "./types";

export function App() {
  const [tab, setTab] = useState<"scan" | "dashboard">("scan");
  const [settings, setSettings] = useState<SettingsStatus | null>(null);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [allItems, setAllItems] = useState<FigureItem[]>([]);
  const [activeSceneId, setActiveSceneId] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [canvasMode, setCanvasMode] = useState<CanvasMode>("select");

  const [shelfLocationInput, setShelfLocationInput] = useState<string>("");
  const [boxThreshold, setBoxThreshold] = useState<number>(0.28);
  const [batchProvider, setBatchProvider] = useState<SearchProviderName>("gemini");
  const [batchVariant, setBatchVariant] = useState<CropVariant>("raw");

  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 되돌릴 수 없는 삭제 전에 한 번 묻는다
  const [confirmAsk, setConfirmAsk] = useState<{
    title: string;
    message: string;
    onYes: () => void;
  } | null>(null);

  const refreshAll = useCallback(async () => {
    const [st, sc, it] = await Promise.all([
      api.getSettingsStatus(),
      api.listScenes(),
      api.listItems(),
    ]);
    setSettings(st);
    setScenes(sc);
    setAllItems(it);
    setActiveSceneId((prev) => (prev && sc.some((s) => s.id === prev) ? prev : sc[0]?.id ?? null));
  }, []);

  useEffect(() => {
    refreshAll().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [refreshAll]);

  const activeScene = useMemo(
    () => scenes.find((s) => s.id === activeSceneId) || null,
    [scenes, activeSceneId]
  );

  const selectedItem = useMemo(
    () => activeScene?.items.find((i) => i.id === selectedItemId) || null,
    [activeScene, selectedItemId]
  );

  const pendingIds = useMemo(
    () => (activeScene?.items ?? []).filter((i) => i.status_state === "detected").map((i) => i.id),
    [activeScene]
  );

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setError(null);
    setBusyMessage("Grounding DINO 탐지 및 크롭 생성 중...");
    try {
      const loc = shelfLocationInput.trim() ? Number(shelfLocationInput) : null;
      const scene = await api.uploadScene(file, loc, boxThreshold);
      await refreshAll();
      setActiveSceneId(scene.id);
      setSelectedItemId(scene.items[0]?.id ?? null);
      setCanvasMode("select");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMessage(null);
    }
  };

  const deleteScene = async (sceneId: string) => {
    setBusyMessage("진열장 삭제 중...");
    try {
      await api.deleteScene(sceneId, true);
      setSelectedItemId(null);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMessage(null);
    }
  };

  const handleDeleteScene = (scene: Scene) => {
    const confirmed = scene.items.filter((i) => i.status_state === "confirmed").length;
    setConfirmAsk({
      title: "사진을 지울까요?",
      message: confirmed
        ? `이 사진에 묶인 확정 피규어 ${confirmed}개가 가격·메모와 함께 지워집니다. 되돌릴 수 없습니다.`
        : `사진과 박스 ${scene.items.length}개를 지웁니다. 되돌릴 수 없습니다.`,
      onYes: () => deleteScene(scene.id),
    });
  };

  /** 오탐 박스는 바로 지우고, 확정한 피규어는 한 번 묻는다 */
  const handleDeleteItem = (itemId: string) => {
    const target = allItems.find((i) => i.id === itemId);
    if (target?.status_state !== "confirmed") {
      void deleteItem(itemId);
      return;
    }
    setConfirmAsk({
      title: "확정한 피규어를 지울까요?",
      message: `"${target.character_name || target.product_title || "이름 없음"}"의 가격·메모까지 지워집니다. 되돌릴 수 없습니다.`,
      onYes: () => deleteItem(itemId),
    });
  };

  const deleteItem = async (itemId: string) => {
    setError(null);
    try {
      await api.deleteItem(itemId);
      if (selectedItemId === itemId) setSelectedItemId(null);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDrawComplete = async (box: [number, number, number, number]) => {
    if (!activeScene) return;
    setError(null);
    setBusyMessage(
      canvasMode === "add" ? "새 박스 크롭 생성 중..." : "영역 재크롭 중..."
    );
    try {
      if (canvasMode === "add") {
        const created = await api.addManualBox(activeScene.id, box);
        await refreshAll();
        setSelectedItemId(created.id);
      } else if (canvasMode === "recrop" && selectedItemId) {
        await api.recropBox(selectedItemId, box);
        await refreshAll();
      }
      setCanvasMode("select");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSearchItem = async (
    itemId: string,
    provider: SearchProviderName,
    variant: CropVariant
  ) => {
    setError(null);
    setBusyMessage(`${provider === "gemini" ? "Gemini Grounding" : "SerpAPI Lens"} 검색 중...`);
    try {
      await api.searchItem(itemId, provider, variant);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMessage(null);
    }
  };

  const handleBatchSearch = async () => {
    if (!activeScene || activeScene.items.length === 0) return;
    // 아직 식별하지 않은 박스만 돌린다. 확정한 박스까지 유료 검색을 다시 돌리지 않는다.
    const idsToRun = pendingIds;
    if (idsToRun.length === 0) return;

    setError(null);
    setBusyMessage(
      `${idsToRun.length}개 피규어 일괄 식별 중 (${
        batchProvider === "gemini" ? "Gemini" : "SerpAPI Lens"
      })...`
    );
    try {
      const res = await api.searchSceneBatch(activeScene.id, idsToRun, batchProvider, batchVariant);
      await refreshAll();
      if (res.errors.length > 0) {
        setError(
          `${idsToRun.length}개 중 ${res.errors.length}개는 식별하지 못했습니다: ${res.errors[0].error}`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSaveItem = async (itemId: string, updates: Partial<FigureItem>) => {
    setError(null);
    try {
      await api.updateItem(itemId, updates);
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <h1>Figure-DB</h1>
          <span>진열장 1칸 스캔 · 식별 · 노션 컬렉션</span>
        </div>

        <nav className="tabs">
          <button
            type="button"
            className={`tab-btn ${tab === "scan" ? "active" : ""}`}
            onClick={() => setTab("scan")}
          >
            <Camera size={16} /> 1. 스캔 & 검수
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === "dashboard" ? "active" : ""}`}
            onClick={() => setTab("dashboard")}
          >
            <Database size={16} /> 2. 대시보드 & Export ({allItems.filter((i) => i.status_state === "confirmed").length})
          </button>
        </nav>

        <div className="status-pills">
          <span className={`pill ${settings?.gemini_configured ? "ok" : ""}`}>
            Gemini {settings?.gemini_configured ? "ON" : "OFF"}
          </span>
          <span className={`pill ${settings?.serpapi_configured ? "ok" : ""}`}>
            SerpAPI {settings?.serpapi_configured ? "ON" : "OFF"}
          </span>
          <span
            className={`pill ${
              settings?.notion_configured && settings?.notion_database_id_configured ? "ok" : ""
            }`}
          >
            Notion {settings?.notion_configured ? "ON" : "OFF"}
          </span>
        </div>
      </header>

      <main className="main-content">
        {error && (
          <div className="error-banner">
            <span>{error}</span>
            <button type="button" className="btn btn-sm" onClick={() => setError(null)}>
              닫기
            </button>
          </div>
        )}

        {tab === "scan" ? (
          <>
            <div className="card">
              <div className="toolbar" style={{ justifyContent: "space-between" }}>
                <div className="toolbar">
                  <label className="btn btn-primary" style={{ cursor: "pointer" }}>
                    <Upload size={15} /> 진열장 사진 업로드 & 탐지
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: "none" }}
                      disabled={Boolean(busyMessage)}
                      onChange={handleUpload}
                    />
                  </label>
                  <input
                    className="input"
                    type="number"
                    style={{ width: 145 }}
                    placeholder="위치 번호 (선택)"
                    value={shelfLocationInput}
                    onChange={(e) => setShelfLocationInput(e.target.value)}
                  />
                  <label style={{ fontSize: "0.82rem", color: "var(--muted)", display: "flex", alignItems: "center", gap: 6 }}>
                    탐지 민감도 ({boxThreshold.toFixed(2)})
                    <input
                      type="range"
                      min={0.18}
                      max={0.45}
                      step={0.02}
                      value={boxThreshold}
                      onChange={(e) => setBoxThreshold(Number(e.target.value))}
                    />
                  </label>
                </div>

                {scenes.length > 0 && (
                  <div className="toolbar">
                    <select
                      className="select"
                      value={activeScene?.id || ""}
                      onChange={(e) => {
                        setActiveSceneId(e.target.value);
                        setSelectedItemId(null);
                      }}
                    >
                      {scenes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.shelf_location ? `[위치 ${s.shelf_location}] ` : ""}
                          {s.filename} ({s.items.length}개)
                        </option>
                      ))}
                    </select>
                    {activeScene && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        disabled={Boolean(busyMessage)}
                        onClick={() => handleDeleteScene(activeScene)}
                      >
                        <Trash2 size={14} /> 사진 삭제
                      </button>
                    )}
                  </div>
                )}
              </div>

              {busyMessage && (
                <div style={{ marginTop: 10, color: "#93c5fd", fontSize: "0.88rem", fontWeight: 600 }}>
                  ⏳ {busyMessage}
                </div>
              )}
            </div>

            {activeScene ? (
              <div className="workspace-grid">
                <div className="card">
                  <div className="toolbar" style={{ justifyContent: "space-between", marginBottom: 12 }}>
                    <div className="toolbar">
                      <button
                        type="button"
                        className={`btn btn-sm ${canvasMode === "select" ? "btn-primary" : ""}`}
                        onClick={() => setCanvasMode("select")}
                      >
                        <MousePointer size={14} /> 선택 / ×오탐 삭제
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${canvasMode === "add" ? "btn-primary" : ""}`}
                        onClick={() => setCanvasMode("add")}
                      >
                        <PlusSquare size={14} /> 새 박스 그리기
                      </button>
                    </div>

                    <div className="toolbar">
                      <select
                        className="select"
                        value={batchProvider}
                        onChange={(e) => setBatchProvider(e.target.value as SearchProviderName)}
                      >
                        <option value="gemini">Gemini Grounding (1차 추천)</option>
                        <option value="serpapi">SerpAPI Lens (정밀)</option>
                      </select>
                      <select
                        className="select"
                        value={batchVariant}
                        onChange={(e) => setBatchVariant(e.target.value as CropVariant)}
                      >
                        <option value="raw">원본 크롭 (빠름 · 기본)</option>
                        <option value="white">누끼 생성 후 검색</option>
                      </select>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={Boolean(busyMessage) || pendingIds.length === 0}
                        title={
                          pendingIds.length === 0
                            ? "아직 식별하지 않은 박스가 없습니다. 다시 찾으려면 박스를 골라 개별 검색을 쓰세요."
                            : undefined
                        }
                        onClick={handleBatchSearch}
                      >
                        {batchProvider === "gemini" ? <Sparkles size={14} /> : <Search size={14} />}
                        남은 박스 일괄 식별 ({pendingIds.length})
                      </button>
                    </div>
                  </div>

                  {canvasMode !== "select" && (
                    <div
                      style={{
                        marginBottom: 10,
                        padding: "8px 12px",
                        borderRadius: 8,
                        background: "rgba(56, 189, 248, 0.14)",
                        fontSize: "0.84rem",
                        color: "#bae6fd",
                      }}
                    >
                      {canvasMode === "add"
                        ? "사진 위에서 드래그해 누락된 피규어나 2인 세트 전체 영역을 새로 추가하세요."
                        : "선택된 피규어의 새 영역(예: 오비츠 커스텀은 얼굴만)을 드래그하면 다시 크롭됩니다."}
                    </div>
                  )}

                  <BboxCanvas
                    imageUrl={activeScene.image_url}
                    imageWidth={activeScene.width}
                    imageHeight={activeScene.height}
                    items={activeScene.items}
                    selectedId={selectedItemId}
                    mode={canvasMode}
                    onSelect={(id) => setSelectedItemId(id)}
                    onDelete={handleDeleteItem}
                    onDrawComplete={handleDrawComplete}
                  />
                </div>

                <ItemInspector
                  item={selectedItem}
                  busy={Boolean(busyMessage)}
                  onSearch={handleSearchItem}
                  onSave={handleSaveItem}
                  onDelete={handleDeleteItem}
                  onStartRecrop={() => setCanvasMode("recrop")}
                />
              </div>
            ) : (
              <div className="card" style={{ marginTop: 16, textAlign: "center", padding: 48, color: "var(--muted)" }}>
                진열장 1칸 사진을 업로드하면 자동으로 피규어 영역을 탐지하고 누끼 크롭을 생성합니다.
              </div>
            )}
          </>
        ) : (
          <DashboardView
            scenes={scenes}
            items={allItems}
            settings={settings}
            onRefresh={refreshAll}
            onError={(msg) => setError(msg)}
            onDeleteItem={handleDeleteItem}
          />
        )}
      </main>

      {confirmAsk && (
        <div className="modal-backdrop" onClick={() => setConfirmAsk(null)}>
          <div className="modal-card" role="alertdialog" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{confirmAsk.title}</h3>
            <p style={{ fontSize: "0.9rem", color: "var(--muted)" }}>{confirmAsk.message}</p>
            <div className="toolbar" style={{ justifyContent: "flex-end", marginTop: 12 }}>
              <button type="button" className="btn" onClick={() => setConfirmAsk(null)}>
                취소
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  const run = confirmAsk.onYes;
                  setConfirmAsk(null);
                  run();
                }}
              >
                지우기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
