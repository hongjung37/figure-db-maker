import type {
  BatchSearchResult,
  CropVariant,
  FigureItem,
  NotionExportResult,
  Scene,
  SearchProviderName,
  SettingsStatus,
} from "./types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, init);
  if (!resp.ok) {
    let msg = `HTTP ${resp.status}`;
    try {
      const data = await resp.json();
      msg = data.detail || JSON.stringify(data);
    } catch {
      // ignore json parse error
    }
    throw new Error(msg);
  }
  return (await resp.json()) as T;
}

export const api = {
  getSettingsStatus: () => request<SettingsStatus>("/api/settings/status"),
  listScenes: () => request<Scene[]>("/api/scenes"),
  getScene: (sceneId: string) => request<Scene>(`/api/scenes/${sceneId}`),
  uploadScene: (file: File, shelfLocation?: number | null, boxThreshold = 0.28) => {
    const form = new FormData();
    form.append("file", file);
    if (shelfLocation !== undefined && shelfLocation !== null) {
      form.append("shelf_location", String(shelfLocation));
    }
    form.append("box_threshold", String(boxThreshold));
    return request<Scene>("/api/scenes", { method: "POST", body: form });
  },
  /** force가 없으면 확정한 피규어가 묶인 사진은 서버가 409로 거절한다 */
  deleteScene: (sceneId: string, force = false) =>
    request<{ deleted: boolean }>(`/api/scenes/${sceneId}${force ? "?force=true" : ""}`, {
      method: "DELETE",
    }),
  addManualBox: (sceneId: string, box: [number, number, number, number]) =>
    request<FigureItem>(`/api/scenes/${sceneId}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ box, label: "manual" }),
    }),
  recropBox: (itemId: string, box: [number, number, number, number]) =>
    request<FigureItem>(`/api/items/${itemId}/box`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ box, label: "recrop" }),
    }),
  searchItem: (
    itemId: string,
    provider: SearchProviderName,
    variant: CropVariant
  ) =>
    request<FigureItem>(`/api/items/${itemId}/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, variant, top_k: 3 }),
    }),
  searchSceneBatch: (
    sceneId: string,
    itemIds: string[],
    provider: SearchProviderName,
    variant: CropVariant
  ) =>
    request<BatchSearchResult>(`/api/scenes/${sceneId}/search-batch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_ids: itemIds, provider, variant, top_k: 3 }),
    }),
  listItems: (statusState?: string) =>
    request<FigureItem[]>(
      statusState ? `/api/items?status_state=${encodeURIComponent(statusState)}` : "/api/items"
    ),
  updateItem: (itemId: string, updates: Partial<FigureItem>) =>
    request<FigureItem>(`/api/items/${itemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    }),
  deleteItem: (itemId: string) =>
    request<{ deleted: boolean }>(`/api/items/${itemId}`, { method: "DELETE" }),
  exportNotion: (payload: {
    item_ids?: string[];
    notion_token?: string;
    database_id?: string;
    include_already_exported?: boolean;
    include_similar?: boolean;
  }) =>
    request<NotionExportResult>("/api/export/notion", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
};
