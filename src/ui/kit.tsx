import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// ---------- Иконки ----------
const paths = {
  today: 'M4 12h3l2-6 4 12 2-6h5',
  eat: 'M7 3v8a2 2 0 0 0 2 2v8M11 3v8M15 3c2 0 3 2 3 5s-1 5-3 5v8',
  progress: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  gear: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7.4-3.5c0-.5 0-1-.1-1.4l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-2.4-1.4L14 2h-4l-.4 2.6a7.4 7.4 0 0 0-2.4 1.4l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2.8l-2 1.6 2 3.4 2.4-1c.7.6 1.5 1 2.4 1.4L10 22h4l.4-2.6c.9-.3 1.7-.8 2.4-1.4l2.4 1 2-3.4-2-1.6c.1-.4.2-.9.2-1.4Z',
  close: 'M6 6l12 12M18 6 6 18',
  back: 'M15 5l-7 7 7 7',
  check: 'M5 12.5l4.5 4.5L19 7',
  map: 'M12 21s-7-6.2-7-11.5a7 7 0 1 1 14 0C19 14.8 12 21 12 21Zm0-8.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM14 6l4 4',
  plus: 'M12 5v14M5 12h14',
  sound: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.5a7.8 7.8 0 0 1 0 11',
  mute: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9.5l5 5M21 9.5l-5 5',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5.5M12 7.6v.4',
  next: 'M9 6l6 6-6 6',
  camera: 'M4 8h3.2L9 5.5h6L16.8 8H20v11H4zM12 16.6a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8Z',
  flip: 'M4 11a8 8 0 0 1 13.7-4.6L20 8.5M20 4v4.5h-4.5M20 13a8 8 0 0 1-13.7 4.6L4 15.5M4 20v-4.5h4.5',
} as const;

export function Icon({ name, size = 24 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

/** Двойное нажатие не должно сохранять дважды: пока первое не закончилось, второе пропускаем. */
export function useLock() {
  const busy = useRef(false);
  return useCallback(async (fn: () => Promise<unknown>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await fn();
    } finally {
      busy.current = false;
    }
  }, []);
}

// ---------- Шторка ----------
// Пока шторка открыта, всё под ней недоступно: ни пальцем, ни экранному диктору.
let sheets = 0;
export const sheetOpen = () => sheets > 0;
function holdPage(by: 1 | -1) {
  sheets += by;
  const root = document.getElementById('root');
  if (root) root.inert = sheets > 0;
  document.body.style.overflow = sheets > 0 ? 'hidden' : '';
}

export function Sheet({ title, onClose, children, full }: { title: string; onClose: () => void; children: ReactNode; /** На весь экран: случайное касание мимо не закроет */ full?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    holdPage(1);
    box.current?.focus({ preventScroll: true });
    return () => {
      holdPage(-1);
      if (from?.isConnected) from.focus({ preventScroll: true });
    };
  }, []);
  // Подсказка с прошлого экрана не должна закрывать поля и кнопки в открытой шторке.
  const toast = useToast();
  useEffect(() => toast(null), [toast]);
  return createPortal(
    <div className="sheet-backdrop" onClick={full ? undefined : onClose} role="presentation">
      <div
        className={full ? 'sheet full' : 'sheet'}
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.stopPropagation();
          onClose();
        }}
      >
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Закрыть">
            <Icon name="close" />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

// ---------- Плюс-минус ----------
export function Stepper(props: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  label?: string;
}) {
  const { value, onChange, step = 1, min = 0, max = 999, unit, label } = props;
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 10) / 10)));
  // Крупный шаг идёт по круглым числам: из 23 вниз — 20, вверх — 25.
  const down = step > 1 ? (Math.ceil(value / step) - 1) * step : value - step;
  const up = step > 1 ? (Math.floor(value / step) + 1) * step : value + step;
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => set(down)} aria-label="Меньше">−</button>
      <div className="value num" aria-live="polite">
        {String(value).replace('.', ',')}
        {unit && <small>{unit}</small>}
      </div>
      <button type="button" onClick={() => set(up)} aria-label="Больше">+</button>
    </div>
  );
}

/** Вес в зале: можно набрать цифрами или подправить на полкило. */
export function WeightInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const set = (v: number) => onChange(Math.min(300, Math.max(0.5, Math.round(v * 100) / 100)));
  return (
    <div className="stepper compact" role="group" aria-label="Вес, кг">
      <button type="button" disabled={value == null} onClick={() => set((value ?? 0) - 0.5)} aria-label="Меньше">−</button>
      <NumberInput decimal max={300} value={value} onChange={onChange} placeholder="сколько кг" ariaLabel="Вес, кг" />
      <button type="button" disabled={value == null} onClick={() => set((value ?? 0) + 0.5)} aria-label="Больше">+</button>
    </div>
  );
}

export function Seg<T extends string | number | boolean>(props: {
  value: T | null | undefined;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className="seg" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={props.value === o.value} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Тост с отменой ----------
interface ToastMsg {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}
type ShowToast = (t: Omit<ToastMsg, 'id'> | null) => void;
const ToastCtx = createContext<ShowToast>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback<ShowToast>((t) => {
    window.clearTimeout(timer.current);
    if (!t) return setMsg(null);
    setMsg({ ...t, id: Date.now() });
    timer.current = window.setTimeout(() => setMsg(null), t.action ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {createPortal(
        <div role="status">
      {msg && (
        <div className="toast" key={msg.id}>
          <span className="grow">{msg.text}</span>
          {msg.action && (
            <button
              onClick={() => {
                msg.action?.run();
                setMsg(null);
              }}
            >
              {msg.action.label}
            </button>
          )}
        </div>
      )}
        </div>,
        document.body,
      )}
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

// ---------- Буфер обмена, файлы ----------
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/** На iPhone «Поделиться» → «Сохранить в Файлы» надёжнее скачивания. false — если отменили. */
export async function saveFile(name: string, text: string, type: string): Promise<boolean> {
  const file = new File([text], name, { type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: name });
      return true;
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

export function NumberInput(props: {
  value: number | null;
  onChange: (v: number | null) => void;
  placeholder?: string;
  decimal?: boolean;
  id?: string;
  big?: boolean;
  ariaLabel?: string;
  /** Больше ввести нельзя: лишняя цифра просто не печатается */
  max?: number;
}) {
  const [text, setText] = useState(props.value == null ? '' : String(props.value).replace('.', ','));
  useEffect(() => {
    const cur = text.trim() === '' ? null : Number(text.replace(',', '.'));
    if (cur !== props.value) setText(props.value == null ? '' : String(props.value).replace('.', ','));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.value]);
  return (
    <input
      id={props.id}
      className={`input num${props.big ? ' big' : ''}`}
      inputMode={props.decimal ? 'decimal' : 'numeric'}
      pattern={props.decimal ? '[0-9]*[.,]?[0-9]*' : '[0-9]*'}
      placeholder={props.placeholder}
      aria-label={props.ariaLabel}
      value={text}
      onChange={(e) => {
        const t = props.decimal
          ? e.target.value.replace(/[^\d.,]/g, '').replace(/^(\d*[.,]?\d{0,2}).*$/, '$1')
          : e.target.value.replace(/\D/g, '');
        const n = Number(t.replace(',', '.'));
        if (n > (props.max ?? 100_000)) return;
        setText(t);
        props.onChange(t.trim() === '' || Number.isNaN(n) ? null : n);
      }}
    />
  );
}
