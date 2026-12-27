import { describe, expect, it } from 'vitest';
import { historyReducer } from '@/client/history';
import { cameFrom, follow, samePlacements, type Layout } from '@/lib/layout';
import { autoPurchase } from '@/lib/purchase';
import { ART, renderArt } from '@/lib/art';
import { rows as backupRows } from '@/lib/backup';
import { CATALOG } from '@/lib/catalog';
import { assignCovers } from '@/lib/cover';
import { addMonths, displayName, sceneTitle, type Figure, type FigureView, type Payment, type Placement } from '@/lib/domain';
import { compareFigures, findDuplicates, pairKey } from '@/lib/duplicates';
import { cropArea, mergeDetections, moveRect, pinchView, rectFrom, resizeRect, zoomAt } from '@/lib/geometry';
import { autoMap, interpretRows, isLegacyCsv, LEGACY_HEADERS, parseCategory, parseCsv, parseDate, parseJson, parseMoney, parseStatus, photoColumn, toCsv, toJson, toLegacyCsv, toMarkdown, decodeText } from '@/lib/io';
import { byKind, heapOf, kindsOf } from '@/lib/goods';
import { arrange, checkPlacements, dimsOf, efficiency, liftOf, snap, type Dims } from '@/lib/planner';
import { filterFigures, parseQuery, sortFigures, stringifyQuery, toggleSort } from '@/lib/query';
import { clip, layoutRows, showcaseSvg, xml, type ShowItem } from '@/lib/showcase';
import { computeStats, monthlyTimeline } from '@/lib/stats';
import { chosung, josa, searchScore, similarity } from '@/lib/text';
import { figureCreate, figureSnapshot, isRealDate } from '@/lib/validate';
import { detectContours, floodMatte } from '@/lib/vision/contour';
import { toPublic } from '@/server/shares';
import { boughtIn, groupBy, lifetime, yearTable } from '@/lib/yearly';

let n = 0;
const fig = (p: Partial<FigureView> = {}): FigureView => ({
  id: `f${++n}`, name: '이름', character: '', series: '', manufacturer: '', category: 'scale', subtype: '', scale: '', genre: '', status: 'owned', height: 20, width: 10, depth: 10, shop: '', purchaseDate: null, releaseDate: null, quantity: 1,
  price: null, estimate: null, soldPrice: null, soldDate: null, hasBox: null, rating: null, note: '', refUrl: '', location: '', selection: '', art: null, image: null, imageW: null, imageH: null, isSample: false, createdAt: '', updatedAt: '', payments: [], placement: null, box: null, ...p,
});

describe('검색', () => {
  it('초성으로 찾는다', () => {
    expect(chosung('세레나')).toBe('ㅅㄹㄴ');
    expect(searchScore('ㅅㄹㄴ', ['세레나'])).toBeGreaterThan(0);
    expect(searchScore('ㅅㄹㄱ', ['세레나'])).toBe(0);
  });
  it('여러 단어는 모두 맞아야 하고 띄어쓰기는 무시한다', () => {
    expect(searchScore('모루 세레나', ['세레나', '모루 스튜디오'])).toBeGreaterThan(0);
    expect(searchScore('모루 카이', ['세레나', '모루 스튜디오'])).toBe(0);
    expect(searchScore('모루스튜디오', ['모루 스튜디오'])).toBeGreaterThan(0);
  });
  it('기호만 있는 검색어는 아무것도 찾지 않는다', () => expect(searchScore('...', ['세레나'])).toBe(0));
});

describe('글자 다듬기', () => {
  it('받침에 맞는 조사', () => {
    expect([josa('나기', '와/과'), josa('단', '와/과'), josa('카이', '을/를'), josa('그란', '을/를'), josa('작품별', '으로/로'), josa('위시', '으로/로'), josa('예약중', '으로/로'), josa('MK-3', '이/가')]).toEqual(['나기와', '단과', '카이를', '그란을', '작품별로', '위시로', '예약중으로', 'MK-3이']);
  });
  it('카메라 파일 이름은 날짜로 바꾼다', () => {
    const d = new Date(2026, 11, 24);
    for (const n of ['IMG_1234.jpg', '1.jpg', '20261224_103055.jpg', 'KakaoTalk_20261224.jpg']) expect(sceneTitle(n, d)).toBe('진열장 사진 12월 24일');
    expect(sceneTitle('거실 유리장.png', d)).toBe('거실 유리장');
  });
});

describe('중복 감지', () => {
  const a = fig({ name: '꼬마콩 하루', character: '하루', manufacturer: '라쿤', category: 'sd' });
  it('같은 제품명을 잡는다', () => expect(compareFigures(a, { ...a, id: 'x', name: '꼬마콩  하루!' })?.level).toBe('same'));
  it('제조사나 스케일이 다르면 중복이 아니다', () => {
    expect(compareFigures(a, { ...a, manufacturer: '모루' })).toBeNull();
    expect(compareFigures({ ...a, scale: '1/7' }, { ...a, scale: '1/8' })).toBeNull();
  });
  it('같은 캐릭터의 다른 제품은 중복이 아니다', () => expect(compareFigures(fig({ name: '세레나 유리정원의 마녀 Ver.', character: '세레나' }), fig({ name: '세레나 겨울 온실 Ver.', character: '세레나' }))).toBeNull());
  it('연도, 버전, 번호, 넨돌이 다르면 이름이 비슷해도 다른 제품이다', () => {
    const levels = (x: string, y: string) => {
      const [p, q] = [fig({ name: x, character: '하루' }), fig({ name: y, character: '하루' })];
      // 이름이 덜 닮아서 빠진 것이면 이 테스트가 뜻이 없다
      expect(similarity(x, y), `${x} / ${y}`).toBeGreaterThanOrEqual(0.6);
      return [compareFigures(p, q)?.level, compareFigures(q, p)?.level];
    };
    for (const [x, y] of [
      ['눈꽃하루2016 경품', '눈꽃하루 2012 경품'],
      ['눈꽃하루 ２０１６', '눈꽃하루 2012'],
      ['꼬마콩 하루', '꼬마콩 하루 2.0'],
      ['꼬마콩 하루 Ver.2', '꼬마콩 하루 Ver.3'],
      ['꼬마콩 하루', '꼬마콩 하루 넨돌'],
      ['넨도로이드 하루', '넨도로이드 돌 하루'],
      ['Nendoroid Haru', 'Nendoroid Doll Haru'],
      ['넨도로이드 061 눈꽃하루', '넨도로이드 725 눈꽃하루'],
      ['꼬마콩 하루 5주년', '꼬마콩 하루 10주년'],
    ]) expect(levels(x, y), `${x} / ${y}`).toEqual([undefined, undefined]);
    // 한쪽에만 적힌 연도와 번호, 스케일·수량·크기는 다른 제품이라는 근거가 아니다
    for (const [x, y] of [
      ['꼬마콩 눈꽃하루', '꼬마콩 눈꽃하루 2016'],
      ['꼬마콩 눈꽃하루', '꼬마콩 725 눈꽃하루'],
      ['꼬마콩 061 눈꽃하루', '꼬마콩 61 눈꽃하루'],
      ['꼬마콩 눈꽃하루 2.0', '꼬마콩 눈꽃하루 Ver.2'],
      ['꼬마콩 하루 1.0', '꼬마콩 하루 피규어'],
      ['눈꽃하루 2016 1/7', '눈꽃하루 2016 1/8'],
      ['꼬마콩 하루 (2체)', '꼬마콩 하루 (3체)'],
      ['꼬마콩 눈꽃하루 20cm', '꼬마콩 눈꽃하루 21.5cm'],
      ['넨도로이드 하루 돌격', '넨도로이드 하루 돌진'],
      ['넨도로이드 돌격 하루', '넨도로이드 하루'],
    ]) expect(levels(x, y), `${x} / ${y}`).toEqual(['likely', 'likely']);
    expect(compareFigures(fig({ name: '꼬마콩 하루 2.0' }), fig({ name: '꼬마콩 하루 2.0' }))?.level).toBe('same');
  });
  it('판매한 것과 의도한 중복은 뺀다', () => {
    const b = { ...a, id: 'b' };
    expect(findDuplicates([a, b])).toHaveLength(1);
    expect(findDuplicates([a, { ...b, status: 'sold' }])).toHaveLength(0);
    expect(findDuplicates([a, b], new Set([pairKey(b.id, a.id)]))).toHaveLength(0);
  });
  it('셋이 서로 이어지면 한 묶음이다', () => expect(findDuplicates([a, { ...a, id: 'b' }, { ...a, id: 'c' }])[0].items).toHaveLength(3));
  it('유사도는 0과 1 사이다', () => {
    expect(similarity('가나다라', '가나다라')).toBe(1);
    expect(similarity('가나다라', '마바사아')).toBe(0);
  });
});

describe('배치 계산', () => {
  it('안쪽에 둘수록 올려 그리되, 들어가는 피규어의 머리는 위 선반에 닿지 않는다', () => {
    expect(liftOf(31, 26, 0)).toBeCloseTo(0.5);
    expect(liftOf(31, 26, 1)).toBeCloseTo(2.6);
    for (const depth of [0, 0.5, 1]) expect(10.4 + liftOf(11, 10.4, depth)).toBeLessThanOrEqual(11);
    // 넘치는 것은 바닥에 붙여 넘친 만큼만 잘리게 한다
    expect(liftOf(11, 11.6, 0.5)).toBe(0);
  });
  const cab = { id: 'c', name: '', width: 60, depth: 30, finish: 'glass' as const, isSample: false, tiers: [{ id: 't1', height: 30, cells: 2 }, { id: 't2', height: 15, cells: 1 }], placements: [] as Placement[] };
  const dims = new Map<string, Dims>([['a', { w: 10, h: 25, d: 10, guessed: false }], ['b', { w: 10, h: 25, d: 10, guessed: false }]]);
  const at = (figureId: string, tierId: string, x: number, z = 10): Placement => ({ figureId, tierId, x, z });
  const kinds = (p: Placement[]) => [...checkPlacements(cab, p, dims).values()].flat().map((i) => i.kind).sort();
  it('높이·폭·깊이 초과를 잡는다', () => {
    expect(kinds([at('a', 't2', 5)])).toEqual(['tall']);
    expect(kinds([at('a', 't1', 55)])).toEqual(['wide']);
    expect(kinds([at('a', 't1', 5, 25)])).toEqual(['deep']);
  });
  it('겹침은 양쪽에, 칸막이에 걸리면 한 번 알린다', () => {
    expect(kinds([at('a', 't1', 5), at('b', 't1', 12)])).toEqual(['overlap', 'overlap']);
    expect(kinds([at('a', 't1', 25)])).toEqual(['divider']);
  });
  it('앞뒤로 떨어져 있거나 딱 붙은 것은 겹침이 아니다', () => {
    expect(kinds([at('a', 't1', 5, 0), at('b', 't1', 5, 15)])).toEqual([]);
    expect(kinds([at('a', 't1', 5), at('b', 't1', 15)])).toEqual([]);
  });
  it('겹치게 놓으면 가까운 빈자리로 붙인다', () => {
    expect(snap(cab, cab.tiers[0], [at('a', 't1', 5)], dims, at('b', 't1', 13.5)).x).toBe(15);
    expect(snap(cab, cab.tiers[1], [], dims, at('b', 't2', 999)).x).toBe(50);
  });
  it('자동 정렬 결과에는 문제가 없고, 안 들어가는 것은 돌려준다', () => {
    const items = [...Array.from({ length: 9 }, () => fig({ height: 12, width: 8, depth: 8, series: '가' })), fig({ height: 28, width: 12, depth: 12 }), fig({ height: 99 })];
    for (const s of ['series', 'height', 'price'] as const) {
      const r = arrange(cab, items, s);
      expect(r.unplaced).toEqual([items[10].id]);
      expect(r.placements).toHaveLength(10);
      const issues = [...checkPlacements(cab, r.placements, new Map(items.map((i) => [i.id, dimsOf(i)]))).values()].flat();
      expect(issues).toEqual([]);
    }
  });
  it('자동 정렬은 한 층에 몰지 않고 나눠 놓는다', () => {
    const wide = { ...cab, tiers: [{ id: 't1', height: 30, cells: 1 }, { id: 't2', height: 30, cells: 1 }] };
    const r = arrange(wide, Array.from({ length: 6 }, () => fig({ width: 8, height: 20, depth: 8 })), 'height');
    expect(['t1', 't2'].map((t) => r.placements.filter((p) => p.tierId === t).length)).toEqual([3, 3]);
  });
  it('공간 효율', () => {
    const e = efficiency({ ...cab }, [at('a', 't1', 0)], dims);
    expect(e.tiers[0].floor).toBeCloseTo(100 / 1800);
    expect(e.tiers[0].gap).toBeCloseTo(30);
    expect(e.tiers[1].gap).toBeCloseTo(60);
    expect(e.count).toBe(1);
  });
  it('크기를 안 적었으면 평균값을 쓰고 알린다', () => expect(dimsOf(fig({ height: null })).guessed).toBe(true));
});

describe('값 해석', () => {
  it('금액', () => {
    expect(['₩12,000', '12000원', '1.2만', '', '무료'].map(parseMoney)).toEqual([12000, 12000, 12000, null, undefined]);
  });
  it('날짜', () => {
    expect(parseDate('2024. 5. 3.')?.value).toBe('2024-05-03');
    expect(parseDate('2024년 5월')).toEqual({ value: '2024-05-01', partial: 'month' });
    expect(parseDate('2024')).toEqual({ value: '2024-01-01', partial: 'year' });
    expect(parseDate('2021이전')).toEqual({ value: '2021-01-01', partial: 'year' });
    expect(parseDate('2024-02-30')).toBeUndefined();
    expect(parseDate('2025-01-02T00:00:00Z')?.value).toBe('2025-01-02');
    expect(isRealDate('2023-02-29')).toBe(false);
  });
  it('상태와 분류', () => {
    expect(['보유', '예약', '판매', '위시', '???'].map(parseStatus)).toEqual(['owned', 'preorder', 'sold', 'wish', undefined]);
    expect(parseCategory('스케일피규어')).toEqual({ category: 'scale', subtype: '' });
    expect(parseCategory('아크릴')).toEqual({ category: 'goods', subtype: '아크릴' });
    expect(parseCategory('넨도로이드').category).toBe('sd');
  });
  it('프라이즈는 프라모델이 아니라 경품이다', () => {
    for (const t of ['프라이즈', '프라이즈 피규어', '경품(프라이즈)', 'Prize figure']) expect(parseCategory(t).category, t).toBe('prize');
    for (const t of ['프라모델', '건프라', 'HG 프라']) expect(parseCategory(t).category, t).toBe('kit');
  });
  it('기존 Figure-DB의 종류를 모두 알아본다', () => {
    const goods = ['아크릴', '누이', '캔뱃지', '키링', '브로마이드+포스터', '책', '블루레이', '음악 앨범', '카드지갑', '옷'];
    expect(goods.map(parseCategory)).toEqual(goods.map((subtype) => ({ category: 'goods', subtype })));
    expect(['스케일피규어', '경품피규어', '넨도로이드', '기타'].map((t) => parseCategory(t).category)).toEqual(['scale', 'prize', 'sd', 'etc']);
    // 한 글자 종류는 다른 말의 일부일 때 잡지 않는다
    expect(parseCategory('책상').category).toBe('etc');
  });
  it('달 더하기', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-12', -12)).toBe('2025-12');
  });
});

describe('가져오기와 내보내기', () => {
  const legacy = `\uFEFF${LEGACY_HEADERS.join(',')}\r\n하루,피규어,넨도로이드,애니,달토끼,보유,필요,2024,"62,000",3,꼬마콩 하루,https://example.com/a,\r\n,굿즈,아크릴,게임,달토끼,판매,,,,,,,\r\n`;
  it('기존 Figure-DB CSV의 열을 모두 알아본다', () => {
    const { headers, rows } = parseCsv(legacy);
    expect(isLegacyCsv(headers)).toBe(true);
    const m = autoMap(headers);
    expect(m).toMatchObject({ 유형: 'character', 종류: 'category', 장르: 'genre', '관련 작품': 'series', 상태: 'status', 선택: 'selection', 구매연도: 'purchaseDate', '산 가격': 'price', 위치: 'location', 제품명: 'name', '참고 링크': 'refUrl', 대분류: null, 썸네일: null });
    const [a, b] = interpretRows(rows, m);
    expect(a.data).toMatchObject({ name: '꼬마콩 하루', character: '하루', category: 'sd', subtype: '넨도로이드', status: 'owned', price: 62000, purchaseDate: '2024-01-01', location: '3', selection: '필요' });
    expect(a.warnings).toHaveLength(1);
    expect(b.errors).toHaveLength(1);
  });
  it('기존 Figure-DB가 수식 방지로 붙인 따옴표를 뗀다', () => {
    const { headers, rows } = parseCsv(`\uFEFF${LEGACY_HEADERS.join(',')}\r\n'=1+1,피규어,기타,애니=게임,'@SUM(A1),보유,,,72000.0,2.0,'-무제-,https://example.com/a,\r\n`);
    const [r] = interpretRows(rows, autoMap(headers));
    expect(r.errors).toEqual([]);
    expect(r.data).toMatchObject({ name: '-무제-', character: '=1+1', series: '@SUM(A1)', genre: '애니=게임', price: 72000, refUrl: 'https://example.com/a' });
  });
  it('외부 사진 주소는 칸에 넣지 않고 따로 알려 준다', () => {
    const rows = [{ 제품명: 'a', 썸네일: ' https://example.com/a.jpg ' }, { 제품명: 'b', 썸네일: '/media/x.jpg' }, { 제품명: 'c', 썸네일: 'javascript:alert(1)' }, { 제품명: 'd' }];
    const r = interpretRows(rows, autoMap(['제품명', '썸네일']));
    expect(r.map((x) => x.photoUrl)).toEqual(['https://example.com/a.jpg', '', '', '']);
    expect(JSON.stringify(r.map((x) => x.data))).not.toContain('example.com');
    expect(photoColumn(['name', 'thumbnail_url'])).toBe('thumbnail_url');
    expect(photoColumn(LEGACY_HEADERS)).toBe('썸네일');
    expect(photoColumn(['name'])).toBeNull();
  });
  it('기존 형식으로 내보냈다가 다시 가져와도 값이 같다', () => {
    const { rows, headers } = parseCsv(legacy);
    const data = interpretRows(rows, autoMap(headers))[0].data as Partial<Figure>;
    const out = parseCsv(toLegacyCsv([fig(data as Partial<FigureView>)]));
    expect(out.headers).toEqual(LEGACY_HEADERS);
    expect(interpretRows(out.rows, autoMap(out.headers))[0].data).toEqual(data);
  });
  it('기존 형식의 대분류와 구매연도는 그쪽 선택지에 맞춘다', () => {
    const row = (p: Partial<FigureView>) => parseCsv(toLegacyCsv([fig(p)])).rows[0];
    const major = (subtype: string, category: Figure['category'] = 'goods') => row({ category, subtype }).대분류;
    expect(['아크릴', '키링', '책', '음악 앨범', '누이', '옷', '손거울', ''].map((t) => major(t))).toEqual(['소형·지류 굿즈', '소형·지류 굿즈', '서적·미디어', '서적·미디어', '인형·의류·기타', '인형·의류·기타', '인형·의류·기타', '인형·의류·기타']);
    expect([major('', 'scale'), major('넨도로이드', 'sd'), major('', 'etc')]).toEqual(['피규어', '피규어', '피규어']);
    expect(['2019-05-01', '2021-12-31', '2022-01-01', null].map((purchaseDate) => row({ purchaseDate }).구매연도)).toEqual(['2021이전', '2021이전', '2022', '']);
  });
  const full = fig({ name: '=SUM(A1), "따옴표"', character: '하루\n둘째 줄', price: 1000, hasBox: false, rating: 4, note: '-5', purchaseDate: '2025-01-31', height: 11.5, status: 'preorder', payments: [{ id: 'p', figureId: 'x', kind: 'deposit', amount: 500, dueDate: null, paidDate: '2025-01-01' }] });
  it('CSV 왕복: 따옴표·줄바꿈·수식 방지 문자를 지킨다', () => {
    const text = toCsv([full]);
    expect(text).toContain("'=SUM");
    const p = parseCsv(text);
    expect(interpretRows(p.rows, autoMap(p.headers))[0].data).toMatchObject({ name: full.name, character: full.character, price: 1000, hasBox: false, rating: 4, note: '-5', height: 11.5, status: 'preorder' });
  });
  it('JSON 왕복: 결제 내역까지 지킨다', () => {
    const p = parseJson(toJson([full], 'now'));
    const r = interpretRows(p.rows, autoMap(p.headers))[0];
    expect(r.errors).toEqual([]);
    expect(r.data).toMatchObject({ name: full.name, payments: [{ kind: 'deposit', amount: 500 }] });
  });
  it('기존 JSON 배열도 읽고, 목록이 없으면 이유를 알려 준다', () => {
    const p = parseJson('[{"character_name":"하루","item_type":"아크릴","purchase_price":1000,"candidates":[]}]');
    expect(interpretRows(p.rows, autoMap(p.headers))[0].data).toMatchObject({ name: '하루', category: 'goods', price: 1000 });
    expect(() => parseJson('{"a":1}')).toThrow('목록');
  });
  it('못 읽은 값은 비우고 경고한다', () => {
    const r = interpretRows([{ 제품명: 'a', 구매가: '비쌈', 평점: '9', 구매일: '언젠가' }], autoMap(['제품명', '구매가', '평점', '구매일']))[0];
    expect(r.errors).toEqual([]);
    expect(r.warnings).toHaveLength(3);
  });
  it('CP949 파일을 읽는다', () => expect(decodeText(new Uint8Array([0xc7, 0xcf, 0xb7, 0xe7]).buffer)).toBe('하루'));
  it('마크다운 표를 깨는 글자를 막는다', () => expect(toMarkdown([fig({ name: 'a|b' })], 't')).toContain('a\\|b'));
  it('링크는 http만 받는다', () => expect(figureCreate.safeParse({ name: 'a', refUrl: 'javascript:alert(1)' }).success).toBe(false));
});

describe('통계', () => {
  const list = [
    fig({ price: 100, estimate: 150, series: '가', payments: [{ id: '1', figureId: '', kind: 'full', amount: 100, dueDate: null, paidDate: '2026-01-10' }] }),
    fig({ price: 200, series: '가' }),
    fig({ status: 'preorder', price: 300, payments: [{ id: '2', figureId: '', kind: 'deposit', amount: 50, dueDate: null, paidDate: '2026-02-01' }, { id: '3', figureId: '', kind: 'balance', amount: 250, dueDate: '2026-03-01', paidDate: null }], releaseDate: '2026-03-15' }),
    fig({ status: 'preorder', payments: [{ id: '4', figureId: '', kind: 'deposit', amount: 30, dueDate: '2026-02-05', paidDate: null }] }),
    fig({ status: 'sold', price: 100, soldPrice: 130 }),
  ];
  it('합계', () => {
    expect(computeStats(list, '2026-02-10')).toMatchObject({ owned: 2, preorder: 2, sold: 1, cost: 300, value: 350, depositPaid: 50, depositUnpaid: 30, balanceUnpaid: 250, overdue: 30, soldGain: 30 });
  });
  it('월별: 낸 돈과 낼 돈을 나누고 범위 밖은 뺀다', () => {
    const m = monthlyTimeline(list, '2026-02', 2);
    expect(m.map((c) => [c.ym, c.paid, c.due, c.releases.length])).toEqual([['2026-02', 50, 30, 0], ['2026-03', 0, 250, 1]]);
  });
  it('빈 컬렉션', () => expect(computeStats([], '2026-01-01').value).toBe(0));
});

describe('연도별 통계', () => {
  const pay = (kind: 'full' | 'deposit' | 'balance' | 'shipping', amount: number, paidDate: string | null, dueDate: string | null = null) => ({ id: `y${++n}`, figureId: 'x', kind, amount, dueDate, paidDate });
  const buy = (name: string, date: string, price: number, p: Partial<FigureView> = {}) => fig({ name, purchaseDate: date, price, payments: [pay('full', price, date)], ...p });
  const list = [
    buy('가', '2022-01-01', 40_000, { series: '갑', category: 'sd' }),
    buy('나', '2022-05-01', 100_000, { series: '을', status: 'sold' }),
    // 2023년에 예약금을, 2024년에 잔금과 배송비를 냈다. 2023년에 산 것이 아니다
    fig({ name: '다', series: '갑', purchaseDate: '2024-02-01', price: 200_000, payments: [pay('deposit', 50_000, '2023-06-01'), pay('balance', 150_000, '2024-02-01'), pay('shipping', 4_000, '2024-02-03')] }),
    // 산 해를 모른다. 가격은 안다
    fig({ name: '라', series: '갑', price: 55_000 }),
    // 받지 않은 예약은 산 개수에 넣지 않는다
    fig({ name: '마', status: 'preorder', price: 90_000, payments: [pay('deposit', 10_000, '2024-03-01'), pay('balance', 80_000, null, '2026-01-01')] }),
    fig({ name: '바', status: 'wish', price: 999_000 }),
    // 가격을 적지 않은 것
    fig({ name: '사', purchaseDate: '2024-01-01', price: null }),
  ];
  const rows = yearTable(list, 2025);
  it('돈은 낸 해에, 개수는 산 해에 넣고, 빈 해도 한 줄을 차지한다', () => {
    expect(rows.map((r) => [r.year, r.paid, r.count, r.avg, r.due, r.change])).toEqual([
      [2022, 140_000, 2, 70_000, 0, null],
      [2023, 50_000, 0, null, 0, -90_000],
      [2024, 164_000, 2, 200_000, 0, 114_000],
      [2025, 0, 0, null, 0, -164_000],
      [2026, 0, 0, null, 80_000, null], // 아직 오지 않은 해는 견주지 않는다
      [null, 55_000, 1, 55_000, 0, null],
    ]);
    expect(rows.map((r) => r.top?.name)).toEqual(['나', undefined, '다', undefined, undefined, '라']);
  });
  it('통틀어 센 값은 줄을 더한 것과 같다', () => {
    const all = lifetime(list, 2025);
    expect(all).toEqual({ paid: 409_000, count: 5, avg: 98_750, perYear: Math.round(354_000 / 4), sold: 1 });
    expect(rows.reduce((s, r) => s + r.paid, 0)).toBe(all.paid);
    expect(rows.reduce((s, r) => s + r.count, 0)).toBe(all.count);
    expect(lifetime([], 2025)).toEqual({ paid: 0, count: 0, avg: null, perYear: null, sold: 0 });
  });
  it('어디에 썼는지 나눠도 합이 맞고, 고른 해만 센다', () => {
    for (const by of ['series', 'category', 'manufacturer', 'band'] as const)
      for (const r of rows) expect(groupBy(list, r.year, by, 'paid').reduce((s, g) => s + g.paid, 0), `${by} ${r.year}`).toBe(r.paid);
    expect(groupBy(list, 'all', 'series', 'paid').map((g) => [g.label, g.paid])).toEqual([['갑', 299_000], ['을', 100_000], ['미입력', 10_000]]);
    expect(groupBy(list, 'all', 'series', 'count').map((g) => [g.label, g.count])).toEqual([['갑', 3], ['을', 1], ['미입력', 1]]);
    expect(groupBy(list, 2022, 'category', 'avg').map((g) => [g.label, g.avg])).toEqual([['스케일 피규어', 100_000], ['데포르메', 40_000]]);
    expect(groupBy(list, 'all', 'band', 'count').map((g) => [g.label, g.count])).toEqual([['3만~5만원', 1], ['5만~10만원', 1], ['10만~20만원', 1], ['20만원 이상', 1], ['미입력', 1]]);
  });
  it('그해에 산 것을 비싼 것부터', () => {
    expect(boughtIn(list, 2024).map((f) => f.name)).toEqual(['다', '사']);
    expect(boughtIn(list, null).map((f) => f.name)).toEqual(['라']);
    expect(boughtIn(list, 'all')).toHaveLength(5);
  });
  it('연도를 잘못 적은 것이 있어도 표가 수백 줄이 되지 않는다', () => {
    const odd = yearTable([buy('옛날', '0205-01-01', 1_000), buy('요즘', '2025-01-01', 1_000)], 2025);
    expect(odd.map((r) => [r.year, r.change])).toEqual([[205, null], [2025, null]]);
  });
});

describe('정렬과 거르기', () => {
  const a = fig({ name: 'a', scale: '1/12', price: null });
  const b = fig({ name: 'b', scale: '1/7', price: 5 });
  const c = fig({ name: 'c', scale: '', price: 5 });
  it('스케일은 크기로, 빈 값은 항상 뒤로', () => {
    expect(sortFigures([c, b, a], [{ key: 'scale', dir: 'asc' }]).map((f) => f.name)).toEqual(['a', 'b', 'c']);
    expect(sortFigures([c, b, a], [{ key: 'scale', dir: 'desc' }]).map((f) => f.name)).toEqual(['b', 'a', 'c']);
  });
  it('여러 기준', () => expect(sortFigures([c, a, b], [{ key: 'price', dir: 'desc' }, { key: 'name', dir: 'asc' }]).map((f) => f.name)).toEqual(['b', 'c', 'a']));
  it('머리글 누르기: 오름, 내림, 해제', () => {
    let s = toggleSort([], 'price', false);
    s = toggleSort(s, 'name', true);
    expect(s).toHaveLength(2);
    s = toggleSort(s, 'price', true);
    expect(s[0].dir).toBe('desc');
    expect(toggleSort(s, 'price', true)).toEqual([{ key: 'name', dir: 'asc' }]);
  });
  it('주소로 저장했다가 그대로 복원한다', () => {
    const q = parseQuery(new URLSearchParams('q=세레&status=owned,이상함&series=-&sort=price:desc,나쁨:asc&dup=1'));
    expect(q.status).toEqual(['owned']);
    expect(q.sort).toEqual([{ key: 'price', dir: 'desc' }]);
    expect(parseQuery(new URLSearchParams(stringifyQuery(q)))).toEqual(q);
  });
  it('미입력으로 거르기', () => expect(filterFigures([a, b, c], { tab: 'figure', q: '', status: [], facets: { scale: '-' }, dup: false, unshot: false, sort: [] })).toEqual([c]));
  it('굿즈 탭은 종류로 거르고 스케일로는 거르지 않는다', () => {
    const q = parseQuery(new URLSearchParams('tab=goods&subtype=키링&scale=1/7&sort=quantity:desc'));
    expect(q).toMatchObject({ tab: 'goods', facets: { subtype: '키링' }, sort: [{ key: 'quantity', dir: 'desc' }] });
    expect(q.facets.scale).toBeUndefined();
    expect(parseQuery(new URLSearchParams(stringifyQuery(q)))).toEqual(q);
    expect(stringifyQuery({ ...q, tab: 'figure' })).not.toContain('subtype');
  });
  it('필요 여부로 거르고, 필요·고민·불필요 차례로 세운다', () => {
    const [no, want, blank, odd, maybe] = ['불필요', '필요', '', '보류', '고민'].map((selection) => fig({ selection }));
    const all = [no, want, blank, odd, maybe];
    expect(sortFigures(all, [{ key: 'selection', dir: 'asc' }])).toEqual([want, maybe, no, odd, blank]);
    expect(sortFigures(all, [{ key: 'selection', dir: 'desc' }]).at(-1)).toBe(blank);
    for (const tab of ['figure', 'goods']) {
      const q = parseQuery(new URLSearchParams(`tab=${tab}&selection=불필요`));
      expect(filterFigures(all, q)).toEqual([no]);
      expect(parseQuery(new URLSearchParams(stringifyQuery(q)))).toEqual(q);
    }
    expect(filterFigures(all, parseQuery(new URLSearchParams('selection=-')))).toEqual([blank]);
  });
  it('분류를 굿즈로 거르던 주소는 굿즈 탭으로 연다', () => expect(parseQuery(new URLSearchParams('status=owned&category=goods'))).toMatchObject({ tab: 'goods', status: ['owned'], facets: {} }));
});

describe('굿즈', () => {
  const g = (name: string, subtype: string, p: Partial<FigureView> = {}) => fig({ name, subtype, category: 'goods', ...p });
  it('종류끼리 정해 둔 차례로 모으고, 모르는 종류는 기타 앞에, 적지 않은 것은 맨 뒤에 둔다', () => {
    const list = [g('가', ''), g('나', '기타'), g('다', '손거울'), g('라', '책'), g('마', '키링'), g('바', '책'), g('사', '키링')];
    expect(byKind(list).map((f) => f.name)).toEqual(['마', '사', '라', '바', '다', '나', '가']);
  });
  it('줄 수와 수량을 따로 센다', () => {
    const list = [g('만화', '책', { quantity: 19, price: 110_000 }), g('소설', '책', { quantity: 1, price: null }), g('곰', '키링', { price: 6_000 })];
    expect([...kindsOf(list)]).toEqual([['키링', { rows: 1, quantity: 1, price: 6_000 }], ['책', { rows: 2, quantity: 20, price: 110_000 }]]);
    expect(heapOf(list)).toEqual({ rows: 3, quantity: 21, price: 116_000 });
  });
  it('이름은 캐릭터보다 앞세운다', () => expect([displayName(g('각청 키링', '키링', { character: '각청' })), displayName(fig({ name: '제품', character: '각청' }))]).toEqual(['각청 키링', '각청']));
  it('이름과 종류가 모두 같을 때만 중복이다', () => {
    const bomb = g('통통폭탄', '누이', { character: '클레' });
    expect(compareFigures(bomb, g('통통폭탄', '누이'))?.level).toBe('same');
    expect(compareFigures(bomb, g('통통폭탄', '기타'))).toBeNull();
    expect(compareFigures(g('코마리 OP', '음악 앨범', { character: '코마리' }), g('코마리 ED', '음악 앨범', { character: '코마리' }))).toBeNull();
  });
  it('수량을 읽고, 읽지 못하면 비워 두어 1개가 되게 한다', () => {
    const p = parseCsv('제품명,분류,수량\n만화,책,19권\n뱃지,캔뱃지,8개\n곰,키링,\n');
    const r = interpretRows(p.rows, autoMap(p.headers));
    expect(r.map((x) => x.data.quantity)).toEqual([undefined, 8, undefined]);
    expect(r.map((x) => x.warnings.length)).toEqual([1, 0, 0]);
    expect(r.every((x) => !x.errors.length)).toBe(true);
    const back = parseCsv(toCsv([g('뱃지', '캔뱃지', { quantity: 8 })]));
    expect(interpretRows(back.rows, autoMap(back.headers))[0].data).toMatchObject({ category: 'goods', subtype: '캔뱃지', quantity: 8 });
  });
  it('종류가 기타여도 대분류가 굿즈면 굿즈로 읽는다', () => {
    const p = parseCsv(`${LEGACY_HEADERS.join(',')}\n백,인형·의류·기타,기타,애니,작품,보유,필요,2024,20000,,백,,\n조립,피규어,기타,애니,작품,보유,필요,2024,20000,,조립,,\n`);
    const [bag, kit] = interpretRows(p.rows, autoMap(p.headers)).map((r) => r.data);
    expect(bag).toMatchObject({ category: 'goods', subtype: '기타' });
    expect(kit.category).toBe('etc');
  });
  it('산 개수와 한 개 평균은 수량으로 센다', () => {
    const list = [g('만화', '책', { quantity: 19, price: 95_000, purchaseDate: '2023-01-01' }), g('곰', '키링', { price: 5_000, purchaseDate: '2023-01-01' }), g('덤', '키링', { quantity: 3, purchaseDate: '2023-01-01' })];
    expect(yearTable(list, 2023)).toMatchObject([{ year: 2023, paid: 100_000, count: 23, avg: 5_000 }]);
    expect(groupBy(list, 'all', 'subtype', 'count').map((r) => [r.label, r.count])).toEqual([['책', 19], ['키링', 4]]);
    // 가격대는 한 개 값으로 나눈다
    expect(groupBy(list, 'all', 'band', 'count').map((r) => [r.label, r.count])).toEqual([['3만원 미만', 20], ['미입력', 3]]);
  });
  it('굿즈를 더해도 피규어 작품의 재킷 색은 그대로다', () => {
    const own = ['가', '나', '다'];
    const before = assignCovers(own);
    const after = assignCovers(own, ['가', 'ㄱ', '가나', '']);
    for (const s of own) expect(after.get(s)).toBe(before.get(s));
    expect([after.has('가나'), after.has('')]).toEqual([true, false]);
  });
  it('공유 화면에는 진열장에 놓은 것만, 진열장을 보여 줄 때 나간다', () => {
    const placed = g('스탠드', '아크릴', { placement: { cabinetId: 'c', tierId: 't', x: 0, z: 0 } });
    const list = [fig({ name: '피규어' }), g('키링', '키링'), placed];
    const names = (showCabinets: boolean) => toPublic(list, { hidePrices: false, statuses: ['owned'], showCabinets }).map((f) => f.name);
    expect([names(true), names(false)]).toEqual([['피규어', '스탠드'], ['피규어']]);
  });
});

describe('박스 편집', () => {
  it('어느 방향으로 그려도 되고 사진 밖은 잘린다', () => expect(rectFrom({ x: 50, y: 60 }, { x: -20, y: 10 }, 100, 100)).toEqual({ x: 0, y: 10, w: 50, h: 50 }));
  it('옮겨도 크기는 그대로', () => expect(moveRect({ x: 80, y: 0, w: 20, h: 20 }, 50, -5, 100, 100)).toEqual({ x: 80, y: 0, w: 20, h: 20 }));
  it('줄여도 뒤집히지 않는다', () => {
    const r = resizeRect({ x: 10, y: 10, w: 40, h: 40 }, 'nw', 500, 500, 100, 100);
    expect(r).toEqual({ x: 42, y: 42, w: 8, h: 8 });
  });
  it('확대해도 가리킨 점은 움직이지 않는다', () => {
    const v = { k: 1, tx: 10, ty: 20 };
    const z = zoomAt(v, 110, 120, 2, 0.1, 10);
    expect([(110 - z.tx) / z.k, (120 - z.ty) / z.k]).toEqual([100, 100]);
    expect(zoomAt(v, 0, 0, 100, 0.1, 10).k).toBe(10);
  });
  it('두 손가락 확대는 손가락 사이의 자리를 따라가고 한도에서 멈춘다', () => {
    const v = { k: 1, tx: 10, ty: 20 };
    const from: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 100, y: 100 }, { x: 200, y: 100 }];
    const z = pinchView(v, from, [{ x: 80, y: 130 }, { x: 280, y: 130 }], 0.1, 10);
    expect(z.k).toBe(2);
    // 처음 두 손가락 가운데(150, 100)에 있던 자리가 지금 가운데(180, 130)에 있다
    expect([(180 - z.tx) / z.k, (130 - z.ty) / z.k]).toEqual([140, 80]);
    expect(pinchView(v, from, from, 0.1, 10)).toEqual(v);
    expect(pinchView(v, from, [{ x: 150, y: 100 }, { x: 150, y: 100 }], 0.5, 10).k).toBe(0.5);
  });
  it('자를 곳은 사진 안의 정수 칸이고, 사진 밖이면 없다', () => {
    expect(cropArea({ x: 10.6, y: 5.2, w: 20, h: 10 }, 100, 50)).toEqual({ left: 10, top: 5, width: 21, height: 11 });
    expect(cropArea({ x: -30, y: -5, w: 50, h: 20 }, 100, 50)).toEqual({ left: 0, top: 0, width: 20, height: 15 });
    expect(cropArea({ x: 90, y: 40, w: 500, h: 500 }, 100, 50)).toEqual({ left: 90, top: 40, width: 10, height: 10 });
    for (const [x, y] of [[100, 0], [0, 50], [900, 900], [-60, 0], [0, -60]]) expect(cropArea({ x, y, w: 50, h: 50 }, 100, 50), `${x},${y}`).toBeNull();
  });
  it('이미 있는 박스와 겹치는 탐지는 버린다', () => expect(mergeDetections([{ x: 0, y: 0, w: 10, h: 10 }], [{ x: 1, y: 0, w: 10, h: 10 }, { x: 50, y: 0, w: 10, h: 10 }])).toHaveLength(1));
  it('되돌리기와 다시 하기', () => {
    let h = { past: [] as number[], now: 0, future: [] as number[] };
    h = historyReducer(h, { type: 'set', value: 1 });
    h = historyReducer(h, { type: 'set', value: 2 });
    h = historyReducer(h, { type: 'undo' });
    expect(h.now).toBe(1);
    expect(historyReducer(h, { type: 'redo' }).now).toBe(2);
    expect(historyReducer(h, { type: 'set', value: 9 }).future).toEqual([]);
  });
  it('밖에서 바뀐 것은 되돌리기 기록 전체에 입히고, 그 사이 한 일은 남긴다', () => {
    const up = (v: number) => v + 10;
    const h = { past: [1], now: 2, future: [3] };
    expect(historyReducer(h, { type: 'sync', from: 2, value: 12, map: up })).toEqual({ past: [11], now: 12, future: [13] });
    expect(historyReducer({ ...h, now: 5 }, { type: 'sync', from: 2, value: 12, map: up }).now).toBe(15);
    expect(historyReducer(h, { type: 'set', value: 7, map: up })).toEqual({ past: [11, 12], now: 7, future: [] });
  });
});

describe('로컬 탐지기', () => {
  const paint = (W: number, H: number, blobs: [number, number, number, number][], shelf?: number) => {
    const d = new Uint8Array(W * H * 3).fill(230);
    const px = (x: number, y: number, v: number[]) => v.forEach((c, i) => (d[(y * W + x) * 3 + i] = c));
    if (shelf) for (let y = shelf; y < shelf + 4; y++) for (let x = 0; x < W; x++) px(x, y, [90, 120, 110]);
    for (const [bx, by, w, h] of blobs) for (let y = by; y < by + h; y++) for (let x = bx; x < bx + w; x++) px(x, y, (((x >> 2) + (y >> 2)) & 1) ? [60, 40, 120] : [200, 80, 60]);
    return { data: d, width: W, height: H };
  };
  it('선반 위의 물체를 하나씩 찾는다', () => {
    const blobs: [number, number, number, number][] = [[40, 60, 40, 100], [150, 80, 36, 80], [270, 50, 44, 110]];
    const found = detectContours(paint(360, 240, blobs, 160));
    expect(found).toHaveLength(3);
    found.forEach((f, i) => {
      expect(Math.abs(f.x - blobs[i][0])).toBeLessThan(6);
      expect(Math.abs(f.w - blobs[i][2])).toBeLessThan(10);
    });
  });
  it('빈 사진과 너무 작은 사진에서는 아무것도 찾지 않는다', () => {
    expect(detectContours(paint(200, 200, []))).toEqual([]);
    expect(detectContours(paint(10, 10, []))).toEqual([]);
  });
  it('배경을 지운다', () => {
    const a = floodMatte(paint(80, 80, [[25, 20, 30, 50]]));
    expect(a[0]).toBe(0);
    expect(a[45 * 80 + 40]).toBe(255);
    // 왼쪽 테두리에 걸친 물체도 지우지 않는다
    expect(floodMatte(paint(80, 80, [[0, 30, 40, 15]]))[38 * 80 + 20]).toBe(255);
  });
});

describe('쇼케이스와 그림', () => {
  const item = (i: number): ShowItem => ({ id: `${i}`, href: `/api/art/${i}`, aspect: 0.5, height: 10 + i, name: `이름${i}`, photo: false });
  it('글자를 이스케이프한다', () => {
    expect(xml('<script>"&\'')).toBe('&lt;script&gt;&quot;&amp;&#39;');
    const s = showcaseSvg([{ ...item(1), name: '<img onerror=x>' }], { title: '</text><script>', owner: '', message: '', facts: [], format: 'portrait', theme: 'day', names: true });
    expect(s).not.toContain('<script>');
    expect(s).not.toContain('<img');
  });
  it('어떤 개수든 모두 담고 폭을 넘지 않는다', () => {
    for (const k of [1, 2, 5, 9, 14]) {
      const { rows, scale } = layoutRows(Array.from({ length: k }, (_, i) => item(i)), 900, 900, 26, 60);
      expect(rows.flatMap((r) => r.items)).toHaveLength(k);
      expect(rows.every((r) => r.items.length > 0)).toBe(true);
      for (const r of rows) expect(r.items.reduce((s, i) => s + i.height * i.aspect * scale, 0)).toBeLessThanOrEqual(900);
    }
    expect(layoutRows([], 900, 900, 26, 60).rows).toEqual([]);
  });
  it('긴 이름을 줄인다', () => expect(clip('아주아주아주아주긴이름', 60, 20)).toMatch(/…$/));
  it('그림 이름은 추가, 되돌리기, 백업에서 같은 규칙을 쓴다', () => {
    for (const [art, ok] of [['blank-scale', true], ['mk2', true], ['../x', false], ['', false]] as const)
      for (const s of [figureCreate.shape.art, figureSnapshot.shape.art, backupRows.figures.shape.art]) expect(s.safeParse(art).success, art).toBe(ok);
  });
  it('카탈로그의 모든 그림이 그려지고 숫자가 깨지지 않는다', () => {
    for (const k of Object.keys(ART)) expect(renderArt(k)).not.toMatch(/NaN|undefined/);
    for (const p of CATALOG) if (p.art) expect(renderArt(p.art)).toContain('<svg');
    expect(renderArt('__proto__')).toBeNull();
    expect(renderArt('없는것')).toBeNull();
  });
});

describe('배치 기록', () => {
  const p = (figureId: string, x = 0, tierId = 't') => ({ figureId, tierId, x, z: 0 });
  const ids = (v: Layout) => [v.here, v.away].map((l) => l.map((q) => `${q.figureId}${q.x}`).sort().join());
  it('순서만 다르면 같은 배치다', () => {
    expect(samePlacements([p('a'), p('b')], [p('b'), p('a')])).toBe(true);
    for (const other of [[p('a')], [p('a'), p('b', 1)], [p('a'), p('b', 0, 'u')], [p('a'), p('c')]]) expect(samePlacements([p('a'), p('b')], other)).toBe(false);
  });
  it('밖에서 바뀐 피규어만 고치고, 이 화면에서 한 일은 그대로 둔다', () => {
    // 밖에서 b가 빠지고, c가 옮겨지고, d가 들어왔다. 여기서는 a를 5로 옮긴 참이다
    const map = follow([p('a'), p('b'), p('c')], [p('a'), p('c', 9), p('d', 2)]);
    expect(ids(map({ here: [p('a', 5), p('b'), p('c')], away: [p('d'), p('e')] }))).toEqual(['a5,c9,d2', 'e0']);
    const v = { here: [p('a')], away: [] };
    expect(follow([p('a')], [p('a')])(v)).toBe(v);
  });
  it('가져온 피규어의 원래 자리는 없던 기록에만 적는다', () => {
    const map = cameFrom(p('f', 7, 'other'));
    expect(ids(map({ here: [p('a')], away: [] }))).toEqual(['a0', 'f7']);
    expect(ids(map({ here: [p('f', 1)], away: [] }))).toEqual(['f1', '']);
    expect(ids(map({ here: [], away: [p('f', 3)] }))).toEqual(['', 'f3']);
  });
});

it('저절로 만든 구매 내역만 골라낸다', () => {
  const f = { status: 'owned' as const, price: 1000, purchaseDate: '2026-01-02' };
  const full = { kind: 'full' as const, amount: 1000, dueDate: null, paidDate: '2026-01-02' };
  const ship = { ...full, kind: 'shipping' as const, amount: 30 };
  expect(autoPurchase(f, [full])).toBe(full);
  expect(autoPurchase(f, [full, ship])).toBe(full);
  expect(autoPurchase({ ...f, status: 'sold' }, [full])).toBe(full);
  const written: Omit<Payment, 'id' | 'figureId'>[][] = [[], [ship], [full, full], [full, { ...full, kind: 'deposit' }], [{ ...full, amount: 999 }], [{ ...full, paidDate: '2026-01-03' }], [{ ...full, paidDate: null }], [{ ...full, dueDate: '2026-01-02' }]];
  for (const pays of written) expect(autoPurchase(f, pays)).toBeUndefined();
  for (const g of [{ ...f, status: 'preorder' as const }, { ...f, price: null }, { ...f, purchaseDate: null }]) expect(autoPurchase(g, [full])).toBeUndefined();
});
