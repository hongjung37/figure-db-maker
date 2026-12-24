import { describe, expect, it } from 'vitest';
import { hasPicture, picturesFirst } from '@/lib/cover';
import { fitLetters, LETTER_BOX, LETTER_GROUNDS, LETTER_LAYOUTS, letteringOf, letterWidth } from '@/lib/lettering';

const fig = (character: string, id = 'a', more = {}) => ({ id, name: `${character} 제품`, character, ...more });
const ids = Array.from({ length: 400 }, (_, i) => `${(i * 7919).toString(16)}f${i}`);
const look = (id: string, name = '치노') => {
  const l = letteringOf(fig(name, id));
  return [l.layout, l.ground, l.right, l.layout === 'echo' ? l.row : '', l.layout === 'ghost' ? l.ghost : ''].join();
};

describe('글자 표지', () => {
  it('한 피규어는 언제나 같은 모양이고, 같은 이름이라도 피규어마다 다르다', () => {
    expect(letteringOf(fig('치노', 'x1'))).toEqual(letteringOf(fig('치노', 'x1')));
    // 이름이 같은 400개에서 나온 모양의 가짓수와, 바로 옆과 똑같은 비율
    expect(new Set(ids.map((id) => look(id))).size).toBeGreaterThan(40);
    expect(ids.slice(1).filter((id, i) => look(id) === look(ids[i])).length / ids.length).toBeLessThan(0.06);
  });
  it('짜임과 바탕이 한쪽으로 몰리지 않는다', () => {
    const all = ids.map((id) => letteringOf(fig('치노', id)));
    for (const l of LETTER_LAYOUTS) expect(all.filter((x) => x.layout === l).length).toBeGreaterThan(400 / 6 / 2);
    for (const g of LETTER_GROUNDS) expect(all.filter((x) => x.ground === g).length).toBeGreaterThan(400 / 3 / 1.5);
  });
  it('어떤 이름이든 어떤 짜임이든 칸을 넘지 않고, 넘친 것 말고는 글자를 잃지 않는다', () => {
    const names = ['엘', 'W', '2B', '치노', '하츠네 미쿠', '거울 나라 앨리스', '프리드리히데어그로세', 'Saber', 'Elizabeth Montgomery', '初音ミク', 'キャロル・マルス・ディーンハイム', '한정판 아크릴 스탠드 겨울 축제 기념 세트 2025'];
    for (const n of names) for (const id of ids.slice(0, 60)) {
      const l = letteringOf(fig(n, id));
      expect(l.lines.join('').replace(/ /g, '')).toBe(n.replace(/ /g, ''));
      for (const t of l.lines) expect(letterWidth(t) * l.size).toBeLessThanOrEqual(LETTER_BOX + 0.01);
      expect((l.rows || l.lines.length) * l.size).toBeLessThanOrEqual(LETTER_BOX + 0.01);
      expect(l.size).toBeGreaterThanOrEqual(9);
    }
  });
  it('줄은 띄어쓰기와 가운뎃점에서 바꾸고, 로마자 낱말은 끊지 않는다', () => {
    expect(fitLetters('거울 나라 앨리스', 56).lines).toEqual(['거울', '나라', '앨리스']);
    expect(fitLetters('Elizabeth Montgomery', 56).lines).toEqual(['Elizabeth', 'Montgomery']);
    expect(fitLetters('キャロル・マルス・ディーン', 56).lines).toEqual(['キャロル・', 'マルス・', 'ディーン']);
    // 띄어쓰기가 없는 긴 이름은 비슷한 길이로 나눈다
    expect(fitLetters('프리드리히데어그로세', 56).lines).toEqual(['프리드리히', '데어그로세']);
  });
  it('끝내 넘치면 줄임표로 끝낸다', () => {
    const l = fitLetters('가나다라 '.repeat(40).trim(), 56);
    expect(l.lines.at(-1)).toMatch(/…$/);
    expect(l.lines.length * l.size).toBeLessThanOrEqual(LETTER_BOX);
    for (const t of l.lines) expect(letterWidth(t) * l.size).toBeLessThanOrEqual(LETTER_BOX + 0.01);
  });
  it('작은 재킷에는 첫 글자를, 두 글자 로마자 이름은 통째로 넣는다', () => {
    const mono = (n: string) => letteringOf(fig(n)).mono;
    expect(['치노', '「별」 아이', 'Saber', '2B', 'W', '初音ミク', '★'].map(mono)).toEqual(['치', '별', 'S', '2B', 'W', '初', '★']);
  });
  it('캐릭터가 없으면 제품명을 쓰고, 적지 않은 제조사와 스케일은 지어내지 않는다', () => {
    expect(letteringOf({ id: 'a', name: '랜덤 박스', character: '' }).lines.join(' ')).toContain('랜덤');
    expect(letteringOf(fig('치노')).credit).toBe('');
    expect(letteringOf(fig('치노', 'a', { manufacturer: '', scale: '1/7' })).credit).toBe('1/7');
    expect(letteringOf(fig('치노', 'a', { manufacturer: '가람 공방', scale: '1/7' })).credit).toBe('가람 공방 1/7');
  });
  it('몇 장만 보일 때는 사진이 있는 것을 앞세우고 나머지 순서는 지킨다', () => {
    const list = [{ id: 1, image: null, art: null }, { id: 2, image: 'a.webp', art: null }, { id: 3, image: null, art: null }, { id: 4, image: null, art: 'kai' }];
    expect(picturesFirst(list).map((f) => f.id)).toEqual([2, 4, 1, 3]);
    expect(hasPicture(list[0])).toBe(false);
  });
});
