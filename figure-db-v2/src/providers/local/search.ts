import { artSize } from '@/lib/art';
import { CATALOG } from '@/lib/catalog';
import { searchScore } from '@/lib/text';
import type { ProductHit, ProductSearchProvider } from '../types';

export const localSearch: ProductSearchProvider = {
  id: 'local-catalog',
  name: '데모 카탈로그',
  async search(query, limit) {
    return CATALOG.map((p, i): ProductHit => {
      const size = p.art ? artSize(p.art) : null;
      return {
        id: `demo-${i}`,
        score: searchScore(query, [p.character, p.name, p.series, p.manufacturer]),
        origin: 'catalog',
        name: p.name, character: p.character, series: p.series, manufacturer: p.manufacturer, category: p.category, scale: p.scale, genre: p.genre,
        height: p.height, depth: p.depth,
        width: size ? Math.round(((p.height * size.w) / size.h) * 10) / 10 : (p.width ?? null),
        releaseDate: null, price: p.price, art: p.art ?? null,
      };
    })
      .filter((h) => h.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  },
};
