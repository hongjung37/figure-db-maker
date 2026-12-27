import { desc, eq } from 'drizzle-orm';
import { isGoods, uid, type Cabinet, type FigureView } from '@/lib/domain';
import type { ShareConfig } from '@/lib/validate';
import { listCabinets } from './cabinets';
import type { Db } from './db';
import { listFigures } from './figures';
import { shares } from './schema';

export interface ShareInfo {
  id: string;
  config: ShareConfig;
  createdAt: string;
}

/** 공유 화면에 나가는 피규어. 구매처·메모·결제 내역은 어떤 설정에서도 넣지 않는다. */
export type PublicFigure = Pick<FigureView, 'id' | 'name' | 'character' | 'series' | 'manufacturer' | 'category' | 'scale' | 'status' | 'height' | 'width' | 'depth' | 'releaseDate' | 'rating' | 'art' | 'image' | 'imageW' | 'imageH' | 'price' | 'estimate'>;

export interface SharePayload {
  config: ShareConfig;
  figures: PublicFigure[];
  cabinets: Cabinet[];
}

export async function listShares(db: Db): Promise<ShareInfo[]> {
  const rows = await db.select().from(shares).orderBy(desc(shares.createdAt));
  return rows.map((r) => ({ id: r.id, config: JSON.parse(r.config) as ShareConfig, createdAt: r.createdAt }));
}

export async function createShare(db: Db, config: ShareConfig): Promise<string> {
  const id = uid();
  await db.insert(shares).values({ id, title: config.title, config: JSON.stringify(config), createdAt: new Date().toISOString() });
  return id;
}

/** 굿즈는 진열장에 놓은 것만, 진열장을 함께 보여 줄 때 나간다 */
export function toPublic(list: FigureView[], config: Pick<ShareConfig, 'hidePrices' | 'statuses' | 'showCabinets'>): PublicFigure[] {
  return list
    .filter((f) => config.statuses.includes(f.status) && (!isGoods(f) || (config.showCabinets && !!f.placement)))
    .map((f) => ({
      id: f.id, name: f.name, character: f.character, series: f.series, manufacturer: f.manufacturer, category: f.category, scale: f.scale, status: f.status,
      height: f.height, width: f.width, depth: f.depth, releaseDate: f.releaseDate, rating: f.rating, art: f.art, image: f.image, imageW: f.imageW, imageH: f.imageH,
      price: config.hidePrices ? null : f.price, estimate: config.hidePrices ? null : f.estimate,
    }));
}

export async function sharePayload(db: Db, id: string): Promise<SharePayload | null> {
  const [r] = await db.select().from(shares).where(eq(shares.id, id));
  if (!r) return null;
  const config = JSON.parse(r.config) as ShareConfig;
  const figures = toPublic(await listFigures(db), config);
  const ids = new Set(figures.map((f) => f.id));
  const cabinets = config.showCabinets ? (await listCabinets(db)).map((c) => ({ ...c, placements: c.placements.filter((p) => ids.has(p.figureId)) })).filter((c) => c.placements.length) : [];
  return { config, figures, cabinets };
}
