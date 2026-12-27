'use client';
import { clsx } from 'clsx';
import { CornerDownLeft, Plus, ScanSearch, Search, SunMoon, Upload, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useFigures, useScenes } from '@/client/data';
import { useUi } from '@/client/ui-state';
import { displayName, isGoods, type FigureView } from '@/lib/domain';
import { searchScore } from '@/lib/text';
import { NAV, toggleTheme } from './AppShell';
import { FigureArt } from './FigureArt';
import { Modal, StatusBadge } from './ui';

type Item = { id: string; group: string; label: string; sub?: string; icon?: LucideIcon; figure?: FigureView; run: () => void };

export function CommandPalette() {
  const { palette, setPalette } = useUi();
  return (
    <Modal open={palette} onClose={() => setPalette(false)} title="찾기" headless width={620}>
      {palette && <Body close={() => setPalette(false)} />}
    </Modal>
  );
}

function Body({ close }: { close: () => void }) {
  const router = useRouter();
  const { openFigure, openNew } = useUi();
  const figures = useFigures();
  const scenes = useScenes();
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);

  const items = useMemo(() => {
    const go = (href: string) => () => router.push(href);
    const actions: (Item & { words: string[] })[] = [
      { id: 'new', group: '할 일', label: '피규어 추가', icon: Plus, run: () => openNew({ values: q ? { character: '', name: q } : {} }), words: ['피규어 추가', '새로 만들기', '등록', 'new'] },
      { id: 'new-goods', group: '할 일', label: '굿즈 추가', icon: Plus, run: () => openNew({ values: { category: 'goods' } }), words: ['굿즈 추가', '키링', '아크릴'] },
      ...NAV.map((n) => ({ id: n.href, group: '이동', label: n.label, icon: n.icon, run: go(n.href), words: [n.label] })),
      { id: 'import', group: '할 일', label: 'CSV · JSON 가져오기', icon: Upload, run: go('/transfer?tab=import'), words: ['가져오기', 'csv', 'json', 'import'] },
      { id: 'theme', group: '할 일', label: '밝은 화면 / 어두운 화면 바꾸기', icon: SunMoon, run: toggleTheme, words: ['테마', '다크', '라이트', '어두운 화면', '밝은 화면'] },
      ...scenes.map((s) => ({ id: s.id, group: '진열장 사진', label: s.title, icon: ScanSearch, run: go(`/scan/${s.id}`), words: [s.title] })),
    ];
    const fig = (f: FigureView): Item => ({ id: f.id, group: isGoods(f) ? '굿즈' : '피규어', label: displayName(f), sub: (isGoods(f) ? [f.subtype, f.series] : [f.name, f.series].filter((s) => s !== displayName(f))).filter(Boolean).join(', '), figure: f, run: () => openFigure(f.id) });
    if (!q.trim()) return [...actions.filter((a) => a.group !== '진열장 사진'), ...figures.filter((f) => !isGoods(f)).slice(0, 5).map(fig)];
    const found = figures
      .map((f) => ({ f, s: searchScore(q, [f.character, f.name, f.series, f.manufacturer, f.shop, f.scale, f.subtype, f.note]) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 30)
      // 묶음 이름이 번갈아 나오지 않게 피규어를 먼저 모은다
      .sort((a, b) => Number(isGoods(a.f)) - Number(isGoods(b.f)))
      .map((x) => fig(x.f));
    const acts = actions.filter((a) => a.id !== 'new' && searchScore(q, a.words) > 0);
    return [...found, ...acts, ...(found.length ? [] : [{ ...actions[0], label: `"${q.trim()}" 새로 추가` }])];
  }, [q, figures, scenes, router, openFigure, openNew]);

  const run = (i?: Item) => {
    if (!i) return;
    close();
    i.run();
  };
  const cur = Math.min(at, items.length - 1);
  return (
    <div>
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search size={19} className="shrink-0 text-ink3" aria-hidden />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={items[cur] ? `pal-${cur}` : undefined}
          aria-label="피규어, 화면, 할 일 찾기"
          placeholder="캐릭터, 작품, 제조사. 초성도 됩니다 (ㅅㄹㄴ)"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            // 한글 조합 중 Enter는 글자를 확정하는 것이므로 실행하지 않는다
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const n = items.length ? (cur + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length : 0;
              setAt(n);
              document.getElementById(`pal-${n}`)?.scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'Enter') {
              e.preventDefault();
              run(items[cur]);
            }
          }}
          className="h-14 min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-ink3"
        />
        <kbd className="shrink-0 font-sans text-[12px] text-ink3">Esc</kbd>
      </div>
      <ul id="palette-list" role="listbox" aria-label="결과" className="max-h-[52vh] overflow-y-auto p-2">
        {items.map((it, i) => (
          <li key={`${it.group}-${it.id}`} role="presentation">
            {(i === 0 || items[i - 1].group !== it.group) && <div className="px-2.5 pb-1 pt-2.5 text-[12.5px] font-semibold text-ink3">{it.group}</div>}
            <div id={`pal-${i}`} role="option" aria-selected={i === cur} onMouseMove={() => i !== cur && setAt(i)} onClick={() => run(it)} className={clsx('flex min-h-11 cursor-pointer items-center gap-3 rounded-ctl px-2.5 py-1', i === cur && 'bg-marksoft')}>
              {it.figure ? <FigureArt figure={it.figure} shadow={false} className="h-10 w-10" /> : it.icon && <span className="grid w-10 place-items-center text-ink2"><it.icon size={18} aria-hidden /></span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{it.label}</span>
                {it.sub && <span className="block truncate text-[13px] text-ink2">{it.sub}</span>}
              </span>
              {it.figure && <StatusBadge status={it.figure.status} />}
              {i === cur && <CornerDownLeft size={15} className="text-ink3" aria-hidden />}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
