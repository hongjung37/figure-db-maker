import { providers } from '@/providers';
import { toCsv, toJson, toLegacyCsv, toMarkdown } from '@/lib/io';
import { STATUSES, todayISO, type Status } from '@/lib/domain';
import { getDb } from '@/server/db';
import { listFigures } from '@/server/figures';
import { fail, route } from '@/server/http';
import { getSettings } from '@/server/settings';
export const dynamic = 'force-dynamic';
export const GET = route(async (req) => {
  const q = new URL(req.url).searchParams;
  const db = await getDb();
  const want = (q.get('status') ?? '').split(',').filter((s): s is Status => (STATUSES as readonly string[]).includes(s));
  const list = (await listFigures(db)).filter((f) => !want.length || want.includes(f.status));
  const day = todayISO();
  const send = (body: string, type: string, name: string) => new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8`, 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' } });
  switch (q.get('format')) {
    case 'csv':
      return send(toCsv(list), 'text/csv', `figure-db-${day}.csv`);
    case 'legacy':
      return send(toLegacyCsv(list), 'text/csv', 'figure-collection.csv');
    case 'json':
      return send(toJson(list, new Date().toISOString()), 'application/json', `figure-db-${day}.json`);
    case 'md': {
      const { owner } = await getSettings(db);
      return send(toMarkdown(list, owner ? `${owner}의 피규어 컬렉션` : '피규어 컬렉션'), 'text/markdown', `figure-db-${day}.md`);
    }
    case 'notion':
      return send(JSON.stringify(await providers.sync.push(list), null, 2), 'application/json', `figure-db-notion-${day}.json`);
    default:
      return fail('format은 csv, legacy, json, md, notion 중 하나여야 합니다.');
  }
});
