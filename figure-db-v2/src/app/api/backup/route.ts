import { backupInfo } from '@/server/backup';
import { dataDir, getDb } from '@/server/db';
import { json, route } from '@/server/http';
export const dynamic = 'force-dynamic';
/** 지금 백업하면 무엇이 담기는지, 복원 직전에 저장해 둔 것은 무엇이 있는지 */
export const GET = route(async () => json(await backupInfo(await getDb(), dataDir())));
