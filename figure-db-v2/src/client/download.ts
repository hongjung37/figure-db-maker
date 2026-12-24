'use client';
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function dataUri(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('그림을 불러오지 못했습니다');
  const blob = await res.blob();
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => no(new Error('그림을 읽지 못했습니다'));
    r.readAsDataURL(blob);
  });
}

function covers(range: string, code: number): boolean {
  return range.split(',').some((part) => {
    const m = part.trim().match(/^U\+([0-9a-f?]+)(?:-([0-9a-f]+))?$/i);
    if (!m) return false;
    const lo = parseInt(m[1].replace(/\?/g, '0'), 16);
    const hi = m[2] ? parseInt(m[2], 16) : parseInt(m[1].replace(/\?/g, 'f'), 16);
    return code >= lo && code <= hi;
  });
}

/** 글에 실제로 쓰인 글자가 든 글꼴 조각만 골라 SVG 안에 심는다. 받은 사람에게 글꼴이 없어도 똑같이 보인다. */
export async function embedFont(family: string, text: string): Promise<string> {
  const codes = [...new Set([...text].map((c) => c.codePointAt(0)!))];
  const jobs: Promise<string>[] = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const r of rules) {
      if (!(r instanceof CSSFontFaceRule) || !r.style.getPropertyValue('font-family').includes(family)) continue;
      const range = r.style.getPropertyValue('unicode-range');
      if (range && !codes.some((c) => covers(range, c))) continue;
      const src = r.style.getPropertyValue('src').match(/url\(["']?([^"')]+)/)?.[1];
      if (!src) continue;
      jobs.push(dataUri(new URL(src, sheet.href ?? location.href).href).then((uri) => `@font-face{font-family:'${family}';font-weight:100 900;src:url(${uri}) format('woff2');${range ? `unicode-range:${range};` : ''}}`));
    }
  }
  return (await Promise.all(jobs)).join('');
}

export async function svgToPng(svg: string, w: number, h: number, scale: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = w * scale;
    c.height = h * scale;
    const ctx = c.getContext('2d')!;
    // 첫 그리기에서는 심어 둔 글꼴이 아직 풀리지 않았을 수 있어 한 번 더 그린다
    ctx.drawImage(img, 0, 0, c.width, c.height);
    await new Promise((r) => setTimeout(r, 120));
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
    if (!blob) throw new Error('PNG로 바꾸지 못했습니다');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}
