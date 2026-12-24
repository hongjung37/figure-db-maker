import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { eq } from 'drizzle-orm';
import yauzl from 'yauzl';
import yazl from 'yazl';
import { BACKUP_JSON, BACKUP_VERSION, BackupError, canonical, checkTables, diffTables, mediaRefs, parseBackup, renameMedia, type BackupDoc, type BackupFile, type BackupInfo, type BackupReview, type SavedBackup, type Tables } from '@/lib/backup';
import { uid } from '@/lib/domain';
import { settingsInput } from '@/lib/validate';
import type { Db } from './db';
import { HttpError } from './http';
import { mediaPath } from './media';
import { boxes, cabinets, figures, meta, payments, placements, scenes, shares, tiers } from './schema';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** 올린 백업을 풀어 두는 곳. 복원하거나 그만두면 지운다 */
const stagingRoot = (dir: string) => path.join(dir, 'restore-tmp');
/** 복원하기 직전의 상태를 저장해 두는 곳 */
const savedRoot = (dir: string) => path.join(dir, 'backups');
const SAVED = /^before-restore-\d{8}-\d{6}-[A-Za-z0-9_-]{1,64}\.zip$/;
const TOKEN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_ZIP = 8 * 1024 ** 3;
const MAX_JSON = 200 * 1024 ** 2;

const code = (e: unknown) => (e as NodeJS.ErrnoException | null)?.code;
const remove = (p: string) => fs.rm(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
const hashOf = (t: Tables) => createHash('sha256').update(canonical(t)).digest('hex');

// ───────────── 지금 상태 읽기

async function readTables(tx: Tx): Promise<Tables> {
  const [saved] = await tx.select().from(meta).where(eq(meta.key, 'settings'));
  let settings: Tables['settings'] = null;
  try {
    if (saved) settings = settingsInput.parse(JSON.parse(saved.value));
  } catch {
    // 읽을 수 없는 설정은 앱도 기본값으로 본다
  }
  return {
    figures: (await tx.select().from(figures)) as Tables['figures'],
    payments: (await tx.select().from(payments)) as Tables['payments'],
    cabinets: (await tx.select().from(cabinets)) as Tables['cabinets'],
    tiers: await tx.select().from(tiers),
    placements: await tx.select().from(placements),
    scenes: await tx.select().from(scenes),
    boxes: (await tx.select().from(boxes)) as Tables['boxes'],
    shares: await tx.select().from(shares),
    settings,
  };
}
/** 표 여러 개를 같은 순간의 모습으로 읽는다 */
const snapshot = (db: Db): Promise<Tables> => db.transaction(readTables);

async function digest(file: string): Promise<{ size: number; sha256: string } | null> {
  const h = createHash('sha256');
  let size = 0;
  try {
    for await (const chunk of createReadStream(file)) {
      h.update(chunk as Buffer);
      size += (chunk as Buffer).length;
    }
  } catch (e) {
    if (code(e) === 'ENOENT') return null;
    throw e;
  }
  return { size, sha256: h.digest('hex') };
}

async function describe(dir: string, tables: Tables): Promise<BackupDoc> {
  const files: BackupFile[] = [];
  const missing: string[] = [];
  for (const name of [...mediaRefs(tables)].sort()) {
    const file = mediaPath(dir, name);
    const d = file && (await digest(file));
    if (d) files.push({ name, ...d });
    else missing.push(name);
  }
  const doc: BackupDoc = { app: 'figure-db', kind: 'backup', version: BACKUP_VERSION, createdAt: new Date().toISOString(), files, missing, tables };
  // 나중에 복원하지 못할 백업을 건네주지 않는다
  try {
    parseBackup(JSON.stringify(doc));
  } catch (e) {
    throw new BackupError(`지금 데이터에 백업할 수 없는 값이 있습니다. ${(e as Error).message}`);
  }
  return doc;
}

// ───────────── 만들기

function zipOf(dir: string, doc: BackupDoc): Readable {
  const zip = new yazl.ZipFile();
  const out = zip.outputStream as Readable;
  zip.on('error', (e: Error) => out.destroy(e));
  zip.addBuffer(Buffer.from(JSON.stringify(doc)), BACKUP_JSON);
  // 사진은 이미 압축된 형식이라 다시 압축하지 않는다
  for (const f of doc.files) zip.addFile(mediaPath(dir, f.name)!, `media/${f.name}`, { compress: false });
  zip.end();
  return out;
}

export const createBackup = async (db: Db, dir: string): Promise<Readable> => zipOf(dir, await describe(dir, await snapshot(db)));

export async function backupInfo(db: Db, dir: string): Promise<BackupInfo> {
  const t = await snapshot(db);
  const refs = [...mediaRefs(t)];
  const sizes = await Promise.all(refs.map(async (r) => fs.stat(mediaPath(dir, r) ?? '').then((s) => s.size, () => null)));
  const found = sizes.filter((s): s is number => s !== null);
  return { figures: t.figures.length, cabinets: t.cabinets.length, scenes: t.scenes.length, shares: t.shares.length, photos: found.length, bytes: found.reduce((a, b) => a + b, 0), missing: refs.length - found.length, saved: await listSaved(dir) };
}

// ───────────── 읽고 검사하기

/** zip을 끝까지 읽어 내용이 온전한지 확인한다. to를 주면 사진과 backup.json을 그곳에 풀어 놓는다. */
export async function readZip(file: string, to?: string): Promise<BackupDoc> {
  let zip: yauzl.ZipFile | undefined;
  try {
    zip = await new Promise<yauzl.ZipFile>((ok, no) => yauzl.open(file, { lazyEntries: true, autoClose: false }, (e, z) => (e ? no(e) : ok(z))));
    const entries = new Map<string, yauzl.Entry>();
    for await (const e of zip.eachEntry()) {
      if (entries.has(e.fileName)) throw new BackupError('백업 파일이 깨져 있습니다 (같은 이름의 파일이 두 개입니다)');
      entries.set(e.fileName, e);
    }
    const head = entries.get(BACKUP_JSON);
    if (!head) throw new BackupError('Figure-DB의 전체 백업 파일이 아닙니다');
    if (head.uncompressedSize > MAX_JSON) throw new BackupError('백업 내용이 너무 큽니다');
    const parts: Buffer[] = [];
    for await (const c of await zip.openReadStreamPromise(head)) parts.push(c as Buffer);
    const json = Buffer.concat(parts).toString('utf8');
    const doc = parseBackup(json);
    for (const f of doc.files) {
      const entry = entries.get(`media/${f.name}`);
      const broken = new BackupError(`백업 파일이 깨져 있습니다 (${f.name} 사진이 ${entry ? '원래와 다릅니다' : '없습니다'})`);
      if (!entry || entry.uncompressedSize !== f.size) throw broken;
      const h = createHash('sha256');
      const tap = new Transform({ transform: (c: Buffer, _e, next) => (h.update(c), next(null, c)) });
      const src = await zip.openReadStreamPromise(entry);
      if (to) {
        const target = mediaPath(to, f.name)!;
        await fs.mkdir(path.dirname(target), { recursive: true });
        await pipeline(src, tap, createWriteStream(target, { flags: 'wx' }));
      } else await pipeline(src, tap, async (s) => { for await (const _ of s); });
      if (h.digest('hex') !== f.sha256) throw broken;
    }
    if (to) await fs.writeFile(path.join(to, BACKUP_JSON), json);
    return doc;
  } catch (e) {
    // 디스크가 찼거나 권한이 없는 것을 파일 탓으로 돌리지 않는다
    if (e instanceof BackupError || /^E(?!RR_)/.test(code(e) ?? '')) throw e;
    throw new BackupError('zip 파일을 읽지 못했습니다. 받다가 끊긴 파일이거나 zip이 아닙니다');
  } finally {
    zip?.close();
  }
}

/** 백업의 사진이 지금 폴더에 있는지. 이름은 같은데 내용이 다르면 clash */
async function compareFiles(dir: string, files: BackupFile[]): Promise<{ add: BackupFile[]; clash: BackupFile[] }> {
  const add: BackupFile[] = [];
  const clash: BackupFile[] = [];
  for (const f of files) {
    const have = await digest(mediaPath(dir, f.name)!);
    if (!have) add.push(f);
    else if (have.sha256 !== f.sha256) clash.push(f);
  }
  return { add, clash };
}

async function review(db: Db, dir: string, token: string, doc: BackupDoc): Promise<BackupReview> {
  const now = await snapshot(db);
  const { add, clash } = await compareFiles(dir, doc.files);
  return {
    token,
    fingerprint: hashOf(now),
    createdAt: doc.createdAt,
    diff: diffTables(now, doc.tables, new Set(clash.map((f) => f.name))),
    photos: { total: doc.files.length, added: add.length + clash.length },
    missing: doc.missing.length,
  };
}

function limit(max: number): Transform {
  let n = 0;
  return new Transform({ transform: (c: Buffer, _e, next) => ((n += c.length) > max ? next(new BackupError('백업 파일이 너무 큽니다')) : next(null, c)) });
}

/** 올린 파일을 따로 풀어 검사하고, 복원하면 무엇이 바뀌는지 돌려준다. 지금 데이터는 건드리지 않는다. */
export async function stageBackup(db: Db, dir: string, input: Readable): Promise<BackupReview> {
  const token = uid();
  const stage = path.join(stagingRoot(dir), token);
  const zip = path.join(stage, 'upload.zip');
  try {
    await fs.mkdir(stage, { recursive: true });
    await pipeline(input, limit(MAX_ZIP), createWriteStream(zip));
    const doc = await readZip(zip, stage);
    await remove(zip);
    return await review(db, dir, token, doc);
  } catch (e) {
    await remove(stage).catch(() => {});
    throw e;
  }
}

async function openStage(dir: string, token: string): Promise<{ stage: string; doc: BackupDoc }> {
  const gone = new HttpError('확인해 둔 백업이 없습니다. 파일을 다시 골라 주세요.', 404);
  if (!TOKEN.test(token)) throw gone;
  const stage = path.join(stagingRoot(dir), token);
  const json = await fs.readFile(path.join(stage, BACKUP_JSON), 'utf8').catch(() => null);
  if (json === null) throw gone;
  return { stage, doc: parseBackup(json) };
}

export async function reviewStaged(db: Db, dir: string, token: string): Promise<BackupReview> {
  return review(db, dir, token, (await openStage(dir, token)).doc);
}
export async function discardStaged(dir: string, token: string): Promise<void> {
  if (TOKEN.test(token)) await remove(path.join(stagingRoot(dir), token));
}
/** 서버를 켤 때 부른다. 확인만 하고 창을 닫은 백업이 남아 있을 수 있다. */
export const clearStaging = (dir: string): Promise<void> => remove(stagingRoot(dir));

// ───────────── 복원 직전 상태 보관

export async function listSaved(dir: string): Promise<SavedBackup[]> {
  const names = (await fs.readdir(savedRoot(dir)).catch(() => [] as string[])).filter((n) => SAVED.test(n));
  const list = await Promise.all(names.map(async (name) => fs.stat(path.join(savedRoot(dir), name)).then((s) => ({ name, at: s.mtime.toISOString(), bytes: s.size }), () => null)));
  return list.filter((s): s is SavedBackup => s !== null).sort((a, b) => (a.at < b.at ? 1 : -1));
}
export async function openSaved(dir: string, name: string): Promise<Readable> {
  const file = path.join(savedRoot(dir), name);
  if (!SAVED.test(name) || !(await fs.stat(file).catch(() => null))) throw new HttpError('없는 저장본입니다.', 404);
  return createReadStream(file);
}
export async function deleteSaved(dir: string, name: string): Promise<void> {
  if (!SAVED.test(name)) throw new HttpError('없는 저장본입니다.', 404);
  await remove(path.join(savedRoot(dir), name));
}

async function saveCurrent(dir: string, now: Tables): Promise<string> {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const name = `before-restore-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${uid()}.zip`;
  const file = path.join(savedRoot(dir), name);
  await fs.mkdir(savedRoot(dir), { recursive: true });
  const part = `${file}.part`;
  try {
    await pipeline(zipOf(dir, await describe(dir, now)), createWriteStream(part, { flags: 'wx' }));
    // 되돌릴 수 없는 저장본이면 복원을 시작하지 않는다
    await readZip(part);
    await fs.rename(part, file);
  } catch (e) {
    await remove(part).catch(() => {});
    throw e;
  }
  return file;
}

// ───────────── 복원

async function replaceAll(tx: Tx, t: Tables): Promise<void> {
  for (const table of [placements, boxes, payments, tiers, shares, scenes, cabinets, figures]) await tx.delete(table);
  const each = async <T>(list: T[], insert: (part: T[]) => Promise<unknown>) => {
    for (let i = 0; i < list.length; i += 200) await insert(list.slice(i, i + 200));
  };
  await each(t.figures, (v) => tx.insert(figures).values(v));
  await each(t.payments, (v) => tx.insert(payments).values(v));
  await each(t.cabinets, (v) => tx.insert(cabinets).values(v));
  await each(t.tiers, (v) => tx.insert(tiers).values(v));
  await each(t.placements, (v) => tx.insert(placements).values(v));
  await each(t.scenes, (v) => tx.insert(scenes).values(v));
  await each(t.boxes, (v) => tx.insert(boxes).values(v));
  await each(t.shares, (v) => tx.insert(shares).values(v));
  // '샘플을 넣은 적 있음' 같은 다른 meta는 이 컴퓨터의 사정이므로 그대로 둔다
  await tx.delete(meta).where(eq(meta.key, 'settings'));
  if (t.settings) await tx.insert(meta).values({ key: 'settings', value: JSON.stringify(t.settings) });
}

const MOVED = '확인하는 동안 데이터가 바뀌었습니다. 바뀐 내용으로 다시 확인해 주세요.';

/**
 * 확인해 둔 백업으로 통째로 바꾼다.
 * 1) 지금 상태를 zip으로 저장 2) 새 사진을 복사 3) 한 트랜잭션에서 표를 교체.
 * 어디서 실패하든 표는 롤백되고 복사한 사진은 지워져, 시작하기 전과 같다. 있던 사진은 덮어쓰지 않는다.
 */
export async function restoreStaged(db: Db, dir: string, token: string, fingerprint: string): Promise<{ saved: string }> {
  const { stage, doc } = await openStage(dir, token);
  const undo: string[] = [];
  try {
    const now = await snapshot(db);
    if (hashOf(now) !== fingerprint) throw new HttpError(MOVED, 409);
    const saved = await saveCurrent(dir, now);
    undo.push(saved);

    const { add, clash } = await compareFiles(dir, doc.files);
    const names = new Map<string, string>();
    // 사진은 주소로 오래 캐시되므로, 이름이 같고 내용이 다르면 새 이름으로 넣는다
    for (const f of clash) names.set(f.name, f.name.replace(/\/[^./]+/, `/${uid()}`));
    for (const f of [...add, ...clash]) {
      const target = mediaPath(dir, names.get(f.name) ?? f.name)!;
      await fs.mkdir(path.dirname(target), { recursive: true });
      try {
        await fs.copyFile(mediaPath(stage, f.name)!, target, fs.constants.COPYFILE_EXCL);
      } catch (e) {
        if (code(e) !== 'EEXIST') undo.push(target);
        throw e;
      }
      undo.push(target);
    }
    const next = renameMedia(doc.tables, names);
    checkTables(next);
    await db.transaction(async (tx) => {
      if (hashOf(await readTables(tx)) !== fingerprint) throw new HttpError(MOVED, 409);
      await replaceAll(tx, next);
      if (hashOf(await readTables(tx)) !== hashOf(next)) throw new Error('복원한 내용이 백업과 다릅니다');
    });
    await remove(stage).catch(() => {});
    return { saved: path.basename(saved) };
  } catch (e) {
    for (const f of undo) await remove(f).catch(() => {});
    if (e instanceof HttpError) throw e;
    console.error(e);
    throw new HttpError(code(e) === 'ENOSPC' ? '디스크 공간이 모자라 복원하지 못했습니다. 원래 데이터는 그대로 있습니다.' : '복원하지 못했습니다. 원래 데이터는 그대로 있습니다.', 500);
  }
}
