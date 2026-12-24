import { Readable } from 'node:stream';
import { todayISO } from '@/lib/domain';
import { createBackup } from '@/server/backup';
import { dataDir, getDb } from '@/server/db';
import { route } from '@/server/http';
export const dynamic = 'force-dynamic';
export const GET = route(async () => {
  const zip = await createBackup(await getDb(), dataDir());
  return new Response(Readable.toWeb(zip) as ReadableStream, { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="figure-db-backup-${todayISO()}.zip"`, 'Cache-Control': 'no-store' } });
});
