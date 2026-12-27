import { z } from 'zod';

/** 사진 앱에서 받은 컷 한 장. 화면에 필요한 것만 남긴다 */
export interface Shot {
  id: string;
  /** 찍은 시각(현지). 카메라 시계가 틀렸던 컷이면 null */
  at: string | null;
}
export interface FigurePhotos {
  /** 이 제품으로 이어진 컷 수. 진열장 전체를 찍은 컷은 뺀다 */
  count: number;
  /** 진열장 전체를 찍어 여럿 속에 함께 나온 컷 수 */
  groupCount: number;
  /** 제품은 모르고 같은 캐릭터로만 이어진 컷까지 센 수 */
  characterCount: number;
  lastAt: string | null;
  recent: Shot[];
  best: Shot[];
}
/** 화면이 받는 답. 사진 앱이 꺼진 것은 오류가 아니라 늘 있는 일이다 */
export type PhotosAnswer = { state: 'off' } | { state: 'down' } | { state: 'unknown' } | ({ state: 'ok'; url: string } & FigurePhotos);
export type UnshotAnswer = { state: 'off' } | { state: 'down' } | { state: 'ok'; ids: string[] };

export const shotId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
/** 옆 패널에 늘어놓는 컷 수 */
export const SHOWN = 6;
/** 한 번에 넘겨 볼 수 있는 컷 수. 나머지는 사진 앱에서 본다 */
export const PREVIEW = 12;

const score = z.number().nullish().catch(null);
const rawShot = z.object({ id: shotId, at: z.string().nullish(), burst: z.string().nullish(), mine: score, ai: score, adobe: score, decision: z.string().nullish(), thumb: z.string().nullish() });
const rawFigure = z.object({ photos: z.array(z.unknown()), shots: z.number().int().min(0).nullish(), group_shots: z.number().int().min(0).nullish(), last_shot_at: z.string().nullish(), character_photos_n: z.number().int().min(0).nullish() });
const rawUnshot = z.object({ certain: z.array(z.object({ id: z.string() })), check: z.array(z.unknown()) });
type Raw = z.infer<typeof rawShot>;

/** 2020년 전은 카메라 시계가 틀린 것이라 날짜로 쓰지 않는다 */
const realTime = (at: string | null | undefined) => (at && /^\d{4}-\d{2}-\d{2}/.test(at) && at >= '2020' ? at : null);
const desc = (a: number | null | undefined, b: number | null | undefined) => (b ?? -1) - (a ?? -1);
const newest = (a: Raw, b: Raw) => (realTime(b.at) ?? '').localeCompare(realTime(a.at) ?? '');

/** 비슷한 컷 묶음에서는 앞의 하나만 남겨 여러 장면이 보이게 한다. 그러고 나서 칸도 못 채우면 그대로 둔다 */
function vary(list: Raw[]): Raw[] {
  const seen = new Set<string>();
  const one = list.filter((s) => !s.burst || (!seen.has(s.burst) && !!seen.add(s.burst)));
  return one.length < SHOWN ? list : one;
}

/**
 * 사진 앱의 피규어 응답을 화면에 쓸 모양으로 바꾼다. 읽을 수 없으면 null.
 * 점수는 매긴 곳마다 잣대가 달라 더하지 않는다. 내 점수, AI 점수, 어도비 점수 차례로 보고, 앞의 것이 같을 때만 다음을 본다.
 */
export function toPhotos(body: unknown): FigurePhotos | null {
  const r = rawFigure.safeParse(body);
  if (!r.success) return null;
  const all = r.data.photos.flatMap((p) => rawShot.safeParse(p).data ?? []).sort(newest);
  // 정리하기로 한 컷과 미리보기가 없는 컷은 세기만 한다
  const good = all.filter((s) => s.decision !== 'drop' && s.thumb !== null);
  const cut = (l: Raw[]): Shot[] => l.slice(0, PREVIEW).map((s) => ({ id: s.id, at: realTime(s.at) }));
  const ranked = good.filter((s) => s.mine != null || s.ai != null || s.adobe != null).sort((a, b) => desc(a.mine, b.mine) || desc(a.ai, b.ai) || desc(a.adobe, b.adobe) || newest(a, b));
  return {
    count: r.data.shots ?? all.length,
    groupCount: r.data.group_shots ?? 0,
    characterCount: r.data.character_photos_n ?? 0,
    lastAt: realTime(all[0]?.at) ?? realTime(r.data.last_shot_at),
    recent: cut(vary(good)),
    best: cut(vary(ranked)),
  };
}

/** 확실히 한 번도 안 찍은 것만. 같은 캐릭터 컷이 있거나 진열장 컷에 나온 것은 넣지 않는다 */
export function toUnshot(body: unknown): string[] | null {
  const r = rawUnshot.safeParse(body);
  return r.success ? r.data.certain.map((f) => f.id) : null;
}

/** 사진 앱의 주소. 이 컴퓨터 안의 http 주소가 아니면 null */
export function localBase(address: string): string | null {
  if (!URL.canParse(address)) return null;
  const u = new URL(address);
  return u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost') && !u.username && !u.password ? u.origin : null;
}
