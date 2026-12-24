export type SearchProviderName = "gemini" | "serpapi";
export type CropVariant = "white" | "raw";

export interface SearchCandidate {
  title: string;
  url: string;
  source_domain: string;
  thumbnail: string | null;
  score: number;
  inferred_type: string;
  character_ko: string;
  series_ko: string;
  /** gemini | serpapi. 예전에 저장된 후보는 빈 문자열 */
  provider?: string;
}

export interface FigureItem {
  id: string;
  scene_id: string;
  box: [number, number, number, number];
  detect_score: number;
  detect_label: string;
  status_state: "detected" | "identified" | "confirmed" | string;
  raw_crop_url: string;
  white_crop_url: string | null;
  candidates: SearchCandidate[];
  character_name: string;
  product_title: string;
  major_category: string;
  item_type: string;
  genre: string;
  series_name: string;
  collection_status: string;
  selection_flag: string;
  purchase_year: string;
  purchase_price: number | null;
  shelf_location: number | null;
  reference_url: string;
  thumbnail_url: string;
  notion_page_id: string | null;
  updated_at: string;
}

export interface Scene {
  id: string;
  filename: string;
  shelf_location: number | null;
  image_url: string;
  width: number;
  height: number;
  created_at: string;
  items: FigureItem[];
}

export interface BatchSearchResult {
  items: FigureItem[];
  errors: Array<{ item_id: string; error: string }>;
}

export interface SettingsStatus {
  gemini_configured: boolean;
  serpapi_configured: boolean;
  notion_configured: boolean;
  notion_database_id_configured: boolean;
}

export interface NotionExportResult {
  exported: Array<{ item_id: string; notion_page_id: string; notion_url: string }>;
  warnings: string[];
  skipped: Array<{
    item_id: string;
    reason: string;
    title?: string;
    notion_title?: string;
    notion_url?: string;
  }>;
  errors: Array<{ item_id: string; error: string }>;
}

export const MAJOR_CATEGORIES = [
  "피규어",
  "소형·지류 굿즈",
  "서적·미디어",
  "인형·의류·기타",
] as const;

export const ITEM_TYPES = [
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
] as const;

/** 종류에 맞는 대분류. 백엔드의 infer_major_category와 같은 규칙이다. */
export function majorCategoryOf(itemType: string): string {
  if (["아크릴", "캔뱃지", "키링", "브로마이드+포스터", "카드지갑"].includes(itemType)) return "소형·지류 굿즈";
  if (["책", "블루레이", "음악 앨범"].includes(itemType)) return "서적·미디어";
  if (["누이", "옷"].includes(itemType)) return "인형·의류·기타";
  return "피규어";
}

export const GENRES = ["애니", "게임"] as const;
export const COLLECTION_STATUSES = ["보유", "예약", "판매"] as const;
export const SELECTION_FLAGS = ["필요", "고민", "불필요"] as const;
export const PURCHASE_YEARS = [
  "",
  "2021이전",
  "2022",
  "2023",
  "2024",
  "2025",
  "2026",
  "2027",
] as const;
