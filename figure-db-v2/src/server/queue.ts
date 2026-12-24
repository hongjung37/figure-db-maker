import { AsyncLocalStorage } from 'node:async_hooks';
import type { Client } from '@libsql/client';
import type { Db } from './db';

/**
 * 연결이 하나뿐이라 트랜잭션이 열려 있는 동안 들어온 다른 요청은 libSQL이 바로 거절한다(TRANSACTION_ACTIVE).
 * 자동 저장과 목록 새로 고침이 겹치는 정도로도 생기므로, 거절하는 대신 앞의 일이 끝날 때까지 줄을 세운다.
 */
export function serialize(db: Db, client: Client): Db {
  const inside = new AsyncLocalStorage<true>();
  let tail: Promise<unknown> = Promise.resolve();
  const wait = <T>(fn: () => Promise<T>): Promise<T> => {
    // 트랜잭션 안에서 바깥 db를 부르면 자기 자신을 영원히 기다리게 되므로 바로 알린다
    if (inside.getStore()) return Promise.reject(new Error('트랜잭션 안에서는 db가 아니라 tx를 써야 합니다'));
    const run = tail.then(fn);
    tail = run.catch(() => {});
    return run;
  };
  const execute = client.execute.bind(client) as (...a: unknown[]) => Promise<never>;
  const batch = client.batch.bind(client);
  client.execute = ((...a: unknown[]) => wait(() => execute(...a))) as Client['execute'];
  client.batch = (...a) => wait(() => batch(...a));
  const transaction = db.transaction.bind(db);
  db.transaction = (fn, config) => wait(() => inside.run(true, () => transaction(fn, config)));
  return db;
}
