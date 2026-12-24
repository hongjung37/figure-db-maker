import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { clearStaging } from './backup';
import { serialize } from './queue';
import * as schema from './schema';
import { seedIfEmpty } from './seed';
import { sweepOrphans } from './media';

export type Db = LibSQLDatabase<typeof schema>;

/** 데이터 폴더. 기본값은 프로젝트의 data/ */
export function dataDir(): string {
  return process.env.FIGURE_DB_DATA || 'data';
}

export async function openDb(dir: string): Promise<Db> {
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true });
  // 상대 경로로 열면 윈도우 드라이브 문자나 한글 사용자명이 URL에 들어가지 않는다
  const rel = path.relative(process.cwd(), path.resolve(dir, 'figure-db.sqlite')).replace(/\\/g, '/');
  // encodeURI는 %만 바꾸고 #과 ?는 그대로 둔다. 폴더 이름에 있으면 거기서 경로가 끊긴다
  const enc = (p: string) => encodeURI(p).replace(/[#?]/g, encodeURIComponent);
  const url = path.isAbsolute(rel) || /^[a-z]:/i.test(rel) ? `file:///${enc(rel.replace(/^\/+/, ''))}` : `file:${enc(rel)}`;
  const client = createClient({ url, concurrency: 1, timeout: 5000 });
  await client.execute('PRAGMA journal_mode = WAL');
  await client.execute('PRAGMA foreign_keys = ON');
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: 'drizzle' });
  return serialize(db, client);
}

const g = globalThis as unknown as { __figureDb?: Promise<Db> };

/** 첫 호출에서 DB를 만들고 샘플을 넣는다. 개발 서버가 모듈을 다시 읽어도 연결은 하나만 쓴다. */
export function getDb(): Promise<Db> {
  if (!g.__figureDb) {
    g.__figureDb = (async () => {
      const db = await openDb(dataDir());
      await seedIfEmpty(db, dataDir());
      await sweepOrphans(db, dataDir()).catch(() => {});
      await clearStaging(dataDir()).catch(() => {});
      return db;
    })();
    g.__figureDb.catch(() => {
      g.__figureDb = undefined;
    });
  }
  return g.__figureDb;
}
