const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';

/** 소문자, 전각→반각. 띄어쓰기와 기호는 남긴다 */
export function fold(s: string): string {
  // NFKC는 초성 낱자(ㄱ)를 다른 코드로 바꿔 버려 쓰지 않는다
  return s.normalize('NFC').replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).toLowerCase();
}

/** 비교용 정규화: 공백·기호 제거, 소문자, 전각→반각 */
export function norm(s: string): string {
  return fold(s).replace(/[\s\-_:;!?.,·~'"“”‘’()[\]/\\&+#]+/g, '');
}

export function chosung(s: string): string {
  let out = '';
  for (const ch of s) {
    const c = ch.charCodeAt(0) - 0xac00;
    out += c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : ch;
  }
  return out;
}

const isChosungOnly = (s: string) => /^[ㄱ-ㅎ]+$/.test(s);

/** 0이면 불일치. 앞에서 맞을수록, 전체에서 차지하는 비중이 클수록 높다. 초성만 입력해도 찾는다. */
export function matchScore(query: string, target: string): number {
  const q = norm(query);
  const t = norm(target);
  if (!q || !t) return 0;
  const hay = isChosungOnly(q) ? chosung(t) : t;
  const at = hay.indexOf(q);
  if (at < 0) return 0;
  return (at === 0 ? 2 : 1) + q.length / hay.length;
}

/** 여러 단어는 모두 어느 필드엔가 들어 있어야 한다 */
export function searchScore(query: string, fields: string[]): number {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  let total = 0;
  for (const w of words) {
    const best = Math.max(0, ...fields.map((f, i) => matchScore(w, f) * (1 - i * 0.08)));
    if (best <= 0) return 0;
    total += best;
  }
  return total / words.length;
}

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

/** Dice 계수 0..1 */
export function similarity(a: string, b: string): number {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const A = bigrams(x);
  const B = bigrams(y);
  let hit = 0;
  for (const [g, c] of A) hit += Math.min(c, B.get(g) ?? 0);
  return (2 * hit) / (x.length - 1 + y.length - 1);
}

/** 받침에 맞는 조사를 붙인다. josa('나기', '와/과') → '나기와', josa('단', '와/과') → '단과' */
export function josa(word: string, pair: '을/를' | '이/가' | '와/과' | '으로/로'): string {
  const c = word.trim().charCodeAt(word.trim().length - 1);
  const digit = /\d$/.test(word.trim());
  // 숫자는 읽는 소리로 받침을 판단한다 (0 영, 1 일, 3 삼, 6 육, 7 칠, 8 팔)
  const tail = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : digit ? ('178'.includes(word.trim().slice(-1)) ? 8 : '036'.includes(word.trim().slice(-1)) ? 1 : 0) : 0;
  const [a, b] = pair.split('/');
  if (pair === '와/과') return word + (tail ? b : a);
  if (pair === '으로/로') return word + (tail && tail !== 8 ? a : b);
  return word + (tail ? a : b);
}
