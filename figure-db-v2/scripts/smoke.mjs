/**
 * 켜져 있는 서버의 주요 API를 한 바퀴 돌며 확인한다.
 *   npm start            (다른 터미널)
 *   npm run smoke        (주소를 바꾸려면 npm run smoke -- http://127.0.0.1:3000)
 * 만든 데이터는 끝나면 스스로 지운다.
 */
const base = process.argv[2] ?? 'http://127.0.0.1:3210';
let failed = 0;
const call = async (method, path, body) => {
  const init = { method, headers: {} };
  if (body instanceof FormData || body instanceof Uint8Array) init.body = body;
  else if (body !== undefined) Object.assign(init, { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
  const res = await fetch(base + path, init);
  const type = res.headers.get('content-type') ?? '';
  return { status: res.status, type, data: type.includes('application/json') && !path.includes('export') ? await res.json() : await res.text() };
};
const check = async (name, fn) => {
  try {
    const note = await fn();
    console.log(`  통과  ${name}${note ? `  (${note})` : ''}`);
  } catch (e) {
    failed++;
    console.log(`  실패  ${name}\n        ${e.message}`);
  }
};
const must = (ok, msg) => {
  if (!ok) throw new Error(msg);
};
const is = (r, status) => must(r.status === status, `상태 코드 ${r.status}, 기대값 ${status}: ${JSON.stringify(r.data).slice(0, 160)}`);

// 1x1이 아닌 진짜 PNG를 브라우저 없이 만들기 위해 샘플 사진을 다시 쓴다
console.log(`Figure-DB 스모크 테스트  ${base}\n`);
let id;
let cab;
let scene;
let share;

await check('서버 상태', async () => is(await call('GET', '/api/health'), 200));
for (const p of ['/', '/collection', '/scan', '/planner', '/share', '/transfer']) await check(`화면 ${p}`, async () => { const r = await call('GET', p); is(r, 200); must(r.data.includes('Figure-DB'), '내용이 비어 있습니다'); });
await check('피규어 추가', async () => { const r = await call('POST', '/api/figures', { name: '스모크 테스트', price: 12000, purchaseDate: '2026-01-05', height: 20 }); is(r, 201); id = r.data.id; must(r.data.payments.length === 1, '구매 내역이 자동으로 생기지 않았습니다'); });
await check('피규어 목록', async () => { const r = await call('GET', '/api/figures'); is(r, 200); must(r.data.some((f) => f.id === id), '방금 추가한 것이 없습니다'); return `${r.data.length}개`; });
await check('피규어 수정', async () => { const r = await call('PATCH', `/api/figures/${id}`, { rating: 5, note: '메모' }); is(r, 200); must(r.data.rating === 5 && r.data.note === '메모', '값이 바뀌지 않았습니다'); });
await check('잘못된 값 거절', async () => is(await call('PATCH', `/api/figures/${id}`, { price: -1 }), 422));
await check('없는 피규어', async () => is(await call('GET', '/api/figures/none'), 404));
await check('통계', async () => { const r = await call('GET', '/api/stats'); is(r, 200); must(r.data.months.length === 18, '월별 자료가 18개월이 아닙니다'); });
await check('진열장 만들기', async () => { const r = await call('POST', '/api/cabinets', { name: '스모크', width: 40, depth: 30, finish: 'glass', tiers: [{ id: 'a', height: 30, cells: 1 }] }); is(r, 201); cab = r.data; });
await check('피규어 배치', async () => { const r = await call('PUT', `/api/cabinets/${cab.id}/placements`, [{ figureId: id, tierId: cab.tiers[0].id, x: 3, z: 4 }]); is(r, 200); must(r.data.length === 1, '배치가 저장되지 않았습니다'); });
await check('사진 올리기', async () => {
  const list = (await call('GET', '/api/scenes')).data;
  must(list.length, '샘플 사진이 없어 건너뜁니다. 데이터 > 샘플에서 넣어 주세요');
  const bytes = await (await fetch(`${base}/api/media/${list[0].image}`)).blob();
  const form = new FormData();
  form.append('file', new File([bytes], '스모크.webp', { type: 'image/webp' }));
  const r = await call('POST', '/api/scenes', form);
  is(r, 201);
  scene = r.data;
  return `${scene.width}×${scene.height}`;
});
let found = [];
await check('자동 탐지 (단계 전송)', async () => {
  const r = await call('POST', `/api/scenes/${scene.id}/detect`);
  is(r, 200);
  const lines = r.data.trim().split('\n').map((l) => JSON.parse(l));
  must(lines[0].type === 'start' && lines.at(-1).type === 'done', '단계가 끝까지 오지 않았습니다');
  found = lines.at(-1).boxes;
  must(found.length > 0, '하나도 찾지 못했습니다');
  return `${lines.filter((l) => l.type === 'stage').length}단계, ${found.length}개 찾음`;
});
await check('박스 저장과 연결', async () => { const r = await call('PUT', `/api/scenes/${scene.id}/boxes`, found.map((b, i) => ({ ...b, id: `smoke${scene.id}${i}`, source: 'auto', figureId: i ? null : id }))); is(r, 200); must(r.data.filter((b) => b.figureId === id).length === 1, '연결되지 않았습니다'); });
await check('크롭 이미지 저장', async () => { const img = new Uint8Array(await (await fetch(`${base}/api/media/${scene.image}`)).arrayBuffer()); const r = await call('PUT', `/api/boxes/smoke${scene.id}0/crop`, img); is(r, 200); must((await fetch(`${base}/api/media/${r.data.crop}`)).ok, '저장한 파일이 열리지 않습니다'); });
await check('제품 검색 (초성)', async () => { const r = await call('GET', `/api/search?q=${encodeURIComponent('ㅅㄹㄴ')}`); is(r, 200); must(r.data.hits[0]?.character === '세레나', '세레나를 찾지 못했습니다'); });
for (const f of ['csv', 'legacy', 'json', 'md', 'notion']) await check(`내보내기 ${f}`, async () => { const r = await call('GET', `/api/export?format=${f}`); is(r, 200); must(r.data.includes('스모크 테스트'), '추가한 피규어가 들어 있지 않습니다'); });
await check('읽기 전용 공유', async () => {
  const r = await call('POST', '/api/shares', { title: '스모크', owner: '', message: '', hidePrices: true, statuses: ['owned'], showCabinets: true });
  is(r, 201);
  share = r.data.id;
  const p = await call('GET', `/api/shares/${share}`);
  is(p, 200);
  must(!JSON.stringify(p.data).includes('"note"') && p.data.figures.every((f) => f.price === null), '감춰야 할 값이 나갔습니다');
  is(await call('GET', `/s/${share}`), 200);
});
await check('가져오기', async () => { const r = await call('POST', '/api/import', { items: [{ name: '스모크 가져오기' }] }); is(r, 201); const f = (await call('GET', '/api/figures')).data.filter((x) => x.name === '스모크 가져오기').map((x) => x.id); is(await call('POST', '/api/figures/bulk', { ids: f, delete: true }), 200); });
// 복원은 하지 않는다. 방금 만든 백업이 지금 상태와 같다고 나오는지만 본다
await check('백업 만들고 읽기', async () => {
  const zip = new Uint8Array(await (await fetch(`${base}/api/backup/file`)).arrayBuffer());
  const r = await call('POST', '/api/backup/inspect', zip);
  is(r, 200);
  is(await call('DELETE', `/api/backup/restore/${r.data.token}`), 200);
  must(r.data.diff.same, '방금 만든 백업이 지금 상태와 다릅니다');
  const bad = await call('POST', '/api/backup/inspect', zip.slice(0, zip.length - 200));
  must(bad.status === 422, `잘린 백업의 상태 코드 ${bad.status}`);
  return `${Math.round(zip.length / 1024)}KB`;
});
await check('다른 사이트의 쓰기 요청 차단', async () => { const r = await fetch(`${base}/api/figures`, { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' }, body: '{"name":"x"}' }); must(r.status === 403, `상태 코드 ${r.status}`); });
await check('폴더 밖 파일 접근 차단', async () => { for (const p of ['..%2f..%2fpackage.json', 'scenes/..%2f..%2ffigure-db.sqlite']) must((await fetch(`${base}/api/media/${p}`)).status === 404, p); });
await check('삭제와 되돌리기', async () => {
  const d = await call('DELETE', `/api/figures/${id}`);
  is(d, 200);
  is(await call('GET', `/api/figures/${id}`), 404);
  is(await call('POST', '/api/figures/restore', d.data.removed), 200);
  const f = await call('GET', `/api/figures/${id}`);
  must(f.data.placement && f.data.box && f.data.payments.length === 1, '연결이 모두 돌아오지 않았습니다');
});
await check('정리', async () => {
  if (id) is(await call('DELETE', `/api/figures/${id}`), 200);
  if (scene) is(await call('DELETE', `/api/scenes/${scene.id}`), 200);
  if (cab) is(await call('DELETE', `/api/cabinets/${cab.id}`), 200);
  if (share) is(await call('DELETE', `/api/shares/${share}`), 200);
});

console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
process.exit(failed ? 1 : 0);
