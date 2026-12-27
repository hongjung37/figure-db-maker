import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const figures = sqliteTable(
  'figures',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    character: text('character').notNull().default(''),
    series: text('series').notNull().default(''),
    manufacturer: text('manufacturer').notNull().default(''),
    category: text('category').notNull().default('scale'),
    /** 기존 Figure-DB의 '종류' 원문(아크릴, 캔뱃지 등)을 잃지 않기 위한 칸 */
    subtype: text('subtype').notNull().default(''),
    scale: text('scale').notNull().default(''),
    genre: text('genre').notNull().default(''),
    status: text('status').notNull().default('owned'),
    height: real('height'),
    width: real('width'),
    depth: real('depth'),
    shop: text('shop').notNull().default(''),
    purchaseDate: text('purchase_date'),
    releaseDate: text('release_date'),
    /** 한 줄로 묶어 적은 개수. 구매가는 이 수량을 모두 합친 값이다 */
    quantity: integer('quantity').notNull().default(1),
    price: integer('price'),
    estimate: integer('estimate'),
    soldPrice: integer('sold_price'),
    soldDate: text('sold_date'),
    hasBox: integer('has_box', { mode: 'boolean' }),
    rating: integer('rating'),
    note: text('note').notNull().default(''),
    refUrl: text('ref_url').notNull().default(''),
    location: text('location').notNull().default(''),
    selection: text('selection').notNull().default(''),
    art: text('art'),
    image: text('image'),
    imageW: integer('image_w'),
    imageH: integer('image_h'),
    isSample: integer('is_sample', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('figures_status_idx').on(t.status), index('figures_series_idx').on(t.series)],
);

export const payments = sqliteTable(
  'payments',
  {
    id: text('id').primaryKey(),
    figureId: text('figure_id').notNull().references(() => figures.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    amount: integer('amount').notNull(),
    dueDate: text('due_date'),
    /** null이면 아직 내지 않은 돈 */
    paidDate: text('paid_date'),
  },
  (t) => [index('payments_figure_idx').on(t.figureId)],
);

export const cabinets = sqliteTable('cabinets', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  width: real('width').notNull(),
  depth: real('depth').notNull(),
  finish: text('finish').notNull().default('glass'),
  sort: integer('sort').notNull().default(0),
  isSample: integer('is_sample', { mode: 'boolean' }).notNull().default(false),
});

export const tiers = sqliteTable(
  'tiers',
  {
    id: text('id').primaryKey(),
    cabinetId: text('cabinet_id').notNull().references(() => cabinets.id, { onDelete: 'cascade' }),
    /** 0이 맨 위 */
    sort: integer('sort').notNull(),
    height: real('height').notNull(),
    cells: integer('cells').notNull().default(1),
  },
  (t) => [index('tiers_cabinet_idx').on(t.cabinetId)],
);

export const placements = sqliteTable('placements', {
  figureId: text('figure_id').primaryKey().references(() => figures.id, { onDelete: 'cascade' }),
  tierId: text('tier_id').notNull().references(() => tiers.id, { onDelete: 'cascade' }),
  /** 왼쪽 벽에서의 거리(cm) */
  x: real('x').notNull(),
  /** 앞 유리에서의 거리(cm) */
  z: real('z').notNull(),
});

export const scenes = sqliteTable('scenes', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  image: text('image').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  isSample: integer('is_sample', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
});

export const boxes = sqliteTable(
  'boxes',
  {
    id: text('id').primaryKey(),
    sceneId: text('scene_id').notNull().references(() => scenes.id, { onDelete: 'cascade' }),
    x: real('x').notNull(),
    y: real('y').notNull(),
    w: real('w').notNull(),
    h: real('h').notNull(),
    label: text('label').notNull().default(''),
    source: text('source').notNull().default('manual'),
    confidence: real('confidence'),
    figureId: text('figure_id').references(() => figures.id, { onDelete: 'set null' }),
    crop: text('crop'),
  },
  (t) => [index('boxes_scene_idx').on(t.sceneId), uniqueIndex('boxes_figure_uq').on(t.figureId)],
);

export const shares = sqliteTable('shares', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  config: text('config').notNull(),
  createdAt: text('created_at').notNull(),
});

export const meta = sqliteTable('meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
