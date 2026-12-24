import { DEFAULT_SETTINGS, type Settings } from '@/lib/validate';
import type { Db } from './db';
import { getMeta } from './figures';

export async function getSettings(db: Db): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...(await getMeta<Partial<Settings>>(db, 'settings', {})) };
}
