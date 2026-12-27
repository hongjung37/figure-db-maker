'use client';
import { clsx } from 'clsx';
import { Bookmark, Check, ChevronLeft, ChevronRight, Clock, PackageCheck, Star, Tag, X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { STATUS_LABEL, type Status } from '@/lib/domain';

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'solid' | 'line' | 'ghost' | 'danger'; size?: 'sm' | 'md'; icon?: LucideIcon };

export function Button({ variant = 'line', size = 'md', icon: Icon, className, children, type = 'button', ...p }: BtnProps) {
  return (
    <button
      type={type}
      className={clsx(
        'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-ctl font-semibold transition-colors disabled:opacity-45',
        size === 'sm' ? 'min-h-8 px-2.5 text-[13px]' : 'min-h-[38px] px-3.5 text-[14px]',
        variant === 'solid' && 'bg-btn text-btnink enabled:hover:opacity-88',
        variant === 'line' && 'border border-line2 bg-raise enabled:hover:border-ink3 enabled:hover:bg-sunk',
        variant === 'ghost' && 'text-ink2 enabled:hover:bg-sunk enabled:hover:text-ink',
        variant === 'danger' && 'border border-red/50 bg-raise text-red enabled:hover:bg-redsoft',
        className,
      )}
      {...p}
    >
      {Icon && <Icon size={size === 'sm' ? 15 : 17} strokeWidth={2} aria-hidden />}
      {children}
    </button>
  );
}

/** 아이콘만 있는 버튼. label은 화면 낭독과 말풍선에 함께 쓴다. */
export function IconButton({ label, icon: Icon, active, className, ...p }: { label: string; icon: LucideIcon; active?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={active} className={clsx('grid size-9 shrink-0 place-items-center rounded-ctl transition-colors disabled:opacity-35', active ? 'bg-marksoft text-accent' : 'text-ink2 enabled:hover:bg-sunk enabled:hover:text-ink', className)} {...p}>
      <Icon size={18} aria-hidden />
    </button>
  );
}

/** 옆으로 넘기는 칸(`useSideways`)의 앞뒤 버튼. 다 보이면 그리지 않고, 휴대폰에서는 밀어서 넘긴다 */
export function Turns({ of: s, name }: { of: { before: boolean; after: boolean; turn: (d: 1 | -1) => void }; name: string }) {
  if (!s.before && !s.after) return null;
  return (
    <div className="-mr-2 hidden sm:flex">
      <IconButton label={`앞의 ${name} 보기`} icon={ChevronLeft} disabled={!s.before} onClick={() => s.turn(-1)} />
      <IconButton label={`뒤의 ${name} 보기`} icon={ChevronRight} disabled={!s.after} onClick={() => s.turn(1)} />
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; icon?: LucideIcon }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex shrink-0 rounded-ctl bg-sunk p-[3px]">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} className={clsx('inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-[3px] px-3 text-[13.5px] font-semibold transition-colors', o.value === value ? 'bg-raise text-ink shadow-[0_1px_2px_rgb(var(--shade)/.18)] dark:bg-line2' : 'text-ink2 hover:text-ink')}>
          {o.icon && <o.icon size={15} aria-hidden />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

const STATUS_ICON: Record<Status, LucideIcon> = { owned: PackageCheck, preorder: Clock, wish: Bookmark, sold: Tag };
export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const Icon = STATUS_ICON[status];
  return (
    <span className={clsx('inline-flex items-center gap-1 whitespace-nowrap text-[12.5px] font-semibold', status === 'owned' && 'text-accent', status === 'preorder' && 'text-amber', status === 'wish' && 'text-ink2', status === 'sold' && 'text-ink3', className)}>
      <Icon size={13.5} aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  );
}

/** 계속 둘지 정리할지. 눈에 띄어야 하는 고민과 불필요에만 색을 준다 */
export const SelectionMark = ({ value }: { value: string }) => (value ? <span className={clsx('whitespace-nowrap text-[13px] font-semibold', value === '불필요' ? 'text-red' : value === '고민' ? 'text-amber' : 'text-ink2')}>{value}</span> : null);

export function Stars({ value, onChange }: { value: number | null; onChange?: (v: number | null) => void }) {
  if (!onChange) {
    if (!value) return null;
    return (
      <span role="img" aria-label={`평점 ${value}점`} className="inline-flex text-ambermark">
        {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={13} fill={i <= value ? 'currentColor' : 'none'} strokeWidth={1.6} className={i <= value ? '' : 'text-line2'} />)}
      </span>
    );
  }
  return (
    <span role="group" aria-label="평점" className="inline-flex text-ambermark">
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" aria-label={`${i}점`} aria-pressed={value === i} onClick={() => onChange(value === i ? null : i)} className="grid size-8 place-items-center">
          <Star size={20} fill={value && i <= value ? 'currentColor' : 'none'} strokeWidth={1.6} className={value && i <= value ? '' : 'text-line2'} />
        </button>
      ))}
    </span>
  );
}

export function Field({ label, error, hint, children, className }: { label: string; error?: string; hint?: ReactNode; children: (p: { id: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }) => ReactNode; className?: string }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-[13px] font-semibold text-ink2">
        {label}
      </label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': note ? `${id}-n` : undefined })}
      {note && (
        <p id={`${id}-n`} className={clsx('mt-1 text-[12.5px]', error ? 'font-semibold text-red' : 'text-ink3')}>
          {note}
        </p>
      )}
    </div>
  );
}

/** 브라우저 기본 dialog를 써서 포커스 가두기와 Esc를 맡긴다 */
export function Modal({ open, onClose, title, children, kind = 'modal', width = 560, footer, headless }: { open: boolean; onClose: () => void; title: string; children: ReactNode; kind?: 'modal' | 'sheet'; width?: number; footer?: ReactNode; headless?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const down = useRef(false);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={ref}
      aria-label={title}
      // 창 안에서 연 창의 cancel과 close도 React에서는 여기로 올라온다. 내 것만 받는다
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      // 크롬은 Esc를 두 번 누르면 cancel을 막아도 창을 닫는다. 아직 열려 있어야 하면 다시 띄운다.
      onClose={(e) => {
        if (e.target !== e.currentTarget) return;
        onClose();
        requestAnimationFrame(() => ref.current?.isConnected && !ref.current.open && ref.current.showModal());
      }}
      // 입력 중 바깥에서 마우스를 놓아도 닫히지 않도록, 누른 곳과 뗀 곳이 모두 바깥일 때만 닫는다
      onPointerDown={(e) => (down.current = e.target === e.currentTarget)}
      onClick={(e) => e.target === e.currentTarget && down.current && onClose()}
      style={{ width: `min(${width}px, 100vw)` }}
      className={clsx('bg-raise text-ink shadow-[0_18px_60px_rgb(var(--shade)/.35)] outline-none', kind === 'sheet' ? 'sheet m-0 ml-auto h-dvh max-h-none max-w-none' : 'modal m-auto max-h-[min(86dvh,860px)] max-w-[calc(100vw-24px)] rounded-[6px]', headless && kind === 'modal' && 'mt-[12vh]')}
    >
      <div className={clsx('flex flex-col', kind === 'sheet' ? 'h-full' : 'max-h-[min(86dvh,860px)]')}>
        {!headless && (
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line py-3 pl-5 pr-3">
            <h2 className="text-[19px]">{title}</h2>
            <IconButton label="닫기" icon={X} onClick={onClose} />
          </header>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        {footer && <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </div>
    </dialog>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <h3 className="text-[19px]">{title}</h3>
      {children && <p className="max-w-[46ch] text-ink2">{children}</p>}
      {action && <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, hideLabel, indeterminate }: { checked: boolean; onChange: (v: boolean) => void; label: string; hideLabel?: boolean; indeterminate?: boolean }) {
  return (
    <label className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-[14px]">
      <span className="relative grid size-[18px] shrink-0 place-items-center">
        <input type="checkbox" className="peer absolute inset-0 cursor-pointer appearance-none rounded-[3px] border border-line2 bg-raise checked:border-mark checked:bg-mark" checked={checked} onChange={(e) => onChange(e.target.checked)} ref={(el) => { if (el) el.indeterminate = !!indeterminate; }} />
        <Check size={13} strokeWidth={3.2} className="pointer-events-none relative text-btnink opacity-0 peer-checked:opacity-100" aria-hidden />
        {indeterminate && !checked && <span className="pointer-events-none absolute h-[2.5px] w-2.5 bg-ink2" />}
      </span>
      <span className={hideLabel ? 'sr-only' : ''}>{label}</span>
    </label>
  );
}
