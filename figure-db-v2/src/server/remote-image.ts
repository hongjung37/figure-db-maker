import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import sharp from 'sharp';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_HOPS = 3;
export class RemoteImageError extends Error {}

/** 공유기, 다른 PC, 이 컴퓨터 안의 서비스처럼 밖에서 보이지 않아야 할 주소 */
const inner = new net.BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) inner.addSubnet(ip, bits, 'ipv4');
for (const [ip, bits] of [['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) inner.addSubnet(ip, bits, 'ipv6');
export function isInner(ip: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  const v = mapped ?? ip;
  const kind = net.isIP(v);
  return kind === 0 || (kind === 6 && /^::ffff:/i.test(v)) || inner.check(v, kind === 6 ? 'ipv6' : 'ipv4');
}

/** 사용자가 직접 정한 v1 서버는 이 컴퓨터 안에 있어도 된다 */
const trusted = () => {
  try {
    return new URL(process.env.FIGURE_DB_V1_URL || 'http://127.0.0.1:8000').host;
  } catch {
    return '';
  }
};

function once(url: URL, signal: AbortSignal): Promise<{ next: string } | { data: Buffer }> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new RemoteImageError('http 주소가 아닙니다');
  const free = url.host === trusted();
  const host = url.hostname.replace(/^\[|\]$/g, '');
  // 주소에 숫자로 적힌 IP는 lookup을 거치지 않는다
  if (!free && net.isIP(host) && isInner(host)) throw new RemoteImageError('내부 주소입니다');
  // 이름을 확인한 뒤 다른 IP로 바뀌는 일이 없도록, 실제로 연결할 주소를 여기서 거른다
  const lookup: net.LookupFunction = (name, opt, cb) =>
    dns.lookup(name, { ...opt, all: true }, (err, list) => {
      if (err) return cb(err, '', 0);
      const ok = free ? list : list.filter((a) => !isInner(a.address));
      if (!ok.length) return cb(new RemoteImageError('내부 주소입니다'), '', 0);
      if (opt.all) (cb as unknown as (e: null, l: dns.LookupAddress[]) => void)(null, ok);
      else cb(null, ok[0].address, ok[0].family);
    });
  return new Promise((ok, fail) => {
    const req = (url.protocol === 'https:' ? https : http).get(url, { lookup, signal, agent: false, headers: { Accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8', 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      const code = res.statusCode ?? 0;
      if (code >= 300 && code < 400 && res.headers.location) return res.destroy(), ok({ next: res.headers.location });
      if (code !== 200) return res.destroy(), fail(new RemoteImageError(`상태 코드 ${code}`));
      const parts: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_BYTES) return res.destroy(), fail(new RemoteImageError('10MB가 넘습니다'));
        parts.push(c);
      });
      res.on('end', () => ok({ data: Buffer.concat(parts) }));
      res.on('error', fail);
    });
    req.on('error', fail);
  });
}

/** 외부 주소의 이미지를 받아 줄인 WebP로 돌려준다. 이미지가 아니면 던진다. */
export async function fetchImage(address: string, side = 900, ms = 10_000): Promise<Buffer> {
  const signal = AbortSignal.timeout(ms);
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const r = await once(url, signal);
    if ('data' in r) {
      const img = sharp(r.data, { limitInputPixels: 80_000_000 });
      // SVG는 다른 파일을 끌어올 수 있는 문서라 사진으로 치지 않는다
      if (!['jpeg', 'png', 'webp', 'gif', 'heif'].includes((await img.metadata()).format ?? '')) throw new RemoteImageError('사진 파일이 아닙니다');
      return img.rotate().resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true }).webp({ quality: 86 }).toBuffer();
    }
    url = new URL(r.next, url);
  }
  throw new RemoteImageError('주소가 계속 바뀝니다');
}
