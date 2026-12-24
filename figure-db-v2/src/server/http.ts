import type { z } from 'zod';
import { BackupError } from '@/lib/backup';
import { firstIssue } from '@/lib/validate';
import { BadInput } from './media';

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export const fail = (message: string, status = 400) => json({ error: message }, status);

export class HttpError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export async function readJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError('요청 형식이 올바르지 않습니다.');
  }
  const r = schema.safeParse(body);
  if (!r.success) throw new HttpError(firstIssue(r.error), 422);
  return r.data;
}

/** 라우트 공통 오류 처리. 내부 오류 문구는 밖으로 내보내지 않는다. */
export function route<C>(fn: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) return fail(e.message, e.status);
      if (e instanceof BadInput || e instanceof BackupError) return fail(e.message, 422);
      console.error(e);
      return fail('저장소에서 문제가 생겼습니다. 터미널 로그를 확인해 주세요.', 500);
    }
  };
}
export type Ctx<P> = { params: Promise<P> };
