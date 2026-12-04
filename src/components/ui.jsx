import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { reduceMotion } from '../lib/motion'
import { monthBounds } from '../lib/time'
import { photoUrl } from '../lib/supabase'

const tones = {
  neutral: 'bg-paper-deep text-soft ring-line',
  ok: 'bg-ok-weak text-ok ring-ok/15',
  warn: 'bg-warn-weak text-warn ring-warn/20',
  info: 'bg-info-weak text-info ring-info/15',
  brand: 'bg-brand-weak text-brand ring-brand/15',
}

export function Badge({ tone = 'neutral', children }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold leading-5 ring-1 ${tones[tone]}`}
    >
      {children}
    </span>
  )
}

export function Button({ variant = 'primary', className = '', ...props }) {
  const styles =
    variant === 'primary'
      ? 'bg-brand-bright text-white shadow-[0_1px_2px_rgba(11,18,38,0.18)] hover:bg-brand hover:shadow-[0_8px_20px_-8px_rgba(47,91,255,0.85)] active:translate-y-px active:shadow-none disabled:bg-brand-bright/40 disabled:shadow-none'
      : variant === 'ghost'
        ? 'text-soft hover:bg-paper-deep hover:text-ink disabled:text-soft/40'
        : 'border border-line bg-surface text-ink shadow-[0_1px_2px_rgba(11,18,38,0.04)] hover:border-brand-bright/50 hover:bg-brand-weak/60 hover:text-brand disabled:text-soft/40'
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition duration-200 disabled:cursor-not-allowed ${styles} ${className}`}
    />
  )
}

const fieldBase =
  'w-full rounded-lg border border-line bg-surface px-3 text-base text-ink transition placeholder:text-soft/60 hover:border-line focus:border-brand/50 focus:ring-4 focus:ring-brand/10 sm:text-sm'

export function Input({ className = '', ...props }) {
  return <input {...props} className={`h-10 ${fieldBase} ${className}`} />
}

export function Select({ className = '', children, ...props }) {
  return (
    <select {...props} className={`h-10 appearance-none ${fieldBase} ${className}`}>
      {children}
    </select>
  )
}

export function Area({ className = '', ...props }) {
  return <textarea {...props} className={`${fieldBase} p-3 ${className}`} />
}

export function SearchSelect({ value, onChange, options, placeholder = 'Tìm', empty = 'Không có kết quả' }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const wrap = useRef(null)
  const current = options.find((o) => o.value === value)
  const q = query.trim().toLowerCase()
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options

  useEffect(() => {
    const onDown = (e) => {
      if (!wrap.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [])

  return (
    <div ref={wrap} className="relative">
      <input
        value={open ? query : (current?.label ?? '')}
        placeholder={placeholder}
        onFocus={() => {
          setOpen(true)
          setQuery('')
        }}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false)
          if (e.key === 'Enter' && shown.length === 1) {
            e.preventDefault()
            onChange(shown[0].value)
            setOpen(false)
            setQuery('')
          }
        }}
        className={`h-11 ${fieldBase} pr-9 sm:h-10`}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-soft"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>

      {open ? (
        <div
          role="listbox"
          className="absolute z-30 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-[var(--shadow-pop)]"
        >
          {shown.length === 0 ? (
            <p className="px-3 py-2 text-sm text-soft">{empty}</p>
          ) : (
            shown.map((o) => (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={o.value === value}
                onClick={() => {
                  onChange(o.value)
                  setOpen(false)
                  setQuery('')
                }}
                className={`flex w-full items-center rounded-md px-3 py-2 text-left text-sm transition ${
                  o.value === value
                    ? 'bg-brand-weak font-semibold text-brand'
                    : 'text-ink hover:bg-paper-deep'
                }`}
              >
                {o.label}
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
}

export function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-soft">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-soft">{hint}</span> : null}
    </label>
  )
}

// Lọc theo tuần trong tháng hiện tại: chọn ngày nào là lọc tuần của ngày đó.
// Trống = cả tháng.
export function WeekFilter({ value, onChange }) {
  const { min, max } = monthBounds()
  return (
    <div className="w-36 shrink-0">
      <Input
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 text-[13px]"
        aria-label="Lọc theo tuần"
      />
    </div>
  )
}

export function Card({ className = '', ...props }) {
  return (
    <div
      {...props}
      className={`rounded-xl border border-line bg-surface shadow-[var(--shadow-card)] ${className}`}
    />
  )
}

export function SectionTitle({ children, right }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-soft">
        <span className="h-1.5 w-1.5 rounded-full bg-brand" />
        {children}
      </h2>
      {right}
    </div>
  )
}

// Nền trắng trượt sang tab đang chọn; vị trí đo từ nút thật nên đúng cả khi xuống dòng.
export function Tabs({ items, value, onChange }) {
  const pill = useRef(null)
  const buttons = useRef([])
  const seen = useRef(false)
  const key = items.map((i) => i.value + i.label).join('|')

  useLayoutEffect(() => {
    const move = (animate) => {
      const el = buttons.current[items.findIndex((i) => i.value === value)]
      const ind = pill.current
      if (!el || !ind) return
      const next = {
        x: el.offsetLeft,
        y: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
        autoAlpha: 1,
      }
      if (animate && seen.current && !reduceMotion()) {
        gsap.to(ind, { ...next, duration: 0.34, ease: 'power3.out' })
      } else {
        gsap.set(ind, next)
      }
      seen.current = true
    }
    move(true)
    const onResize = () => move(false)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, key])

  return (
    <div
      role="tablist"
      className="relative flex flex-wrap gap-1 rounded-xl border border-line bg-paper-deep/60 p-1"
    >
      <span
        ref={pill}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 rounded-lg bg-surface opacity-0 shadow-[0_1px_2px_rgba(11,18,38,0.08)]"
      />
      {items.map((item, i) => {
        const active = value === item.value
        return (
          <button
            key={item.value}
            ref={(n) => {
              buttons.current[i] = n
            }}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.value)}
            className={`relative z-10 flex h-8 flex-1 items-center justify-center whitespace-nowrap rounded-lg px-2 text-[12px] font-semibold transition-colors duration-200 sm:px-3 sm:text-[13px] ${
              active ? 'text-brand' : 'text-soft hover:text-ink'
            }`}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}

export function Sheet({ open, onClose, title, footer, children }) {
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (!open || !ref.current || reduceMotion()) return
    const ctx = gsap.context(() => {
      gsap.from('[data-sheet-backdrop]', { opacity: 0, duration: 0.2, ease: 'power1.out' })
      gsap.from('[data-sheet-panel]', {
        y: 24,
        scale: 0.985,
        opacity: 0,
        duration: 0.34,
        ease: 'power3.out',
      })
    }, ref)
    return () => ctx.revert()
  }, [open])

  if (!open) return null
  return (
    <div ref={ref} className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <button
        aria-label="Đóng"
        onClick={onClose}
        data-sheet-backdrop
        className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        data-sheet-panel
        className="relative flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop sm:max-w-lg"
      >
        <div className="shrink-0 px-4 pt-4 sm:px-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-base font-semibold tracking-tight">{title}</h3>
            <button
              onClick={onClose}
              aria-label="Đóng"
              className="-mr-2 grid h-9 w-9 shrink-0 place-items-center rounded-full text-soft transition hover:bg-paper-deep hover:text-ink"
            >
              <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M5 5l10 10M15 5L5 15" />
              </svg>
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 sm:px-5 sm:pb-5">
          {children}
        </div>
        {footer ? (
          <div className="shrink-0 border-t border-line bg-surface px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-5 sm:pb-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  )
}

// Hộp xác nhận trong trang, thay window.confirm.
export function Confirm({
  open,
  title = 'Xác nhận',
  message,
  confirmLabel = 'Đồng ý',
  cancelLabel = 'Hủy',
  busy = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Sheet open={open} onClose={onCancel} title={title}>
      <p className="text-sm text-soft">{message}</p>
      <div className="mt-4 flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button className="flex-1" onClick={onConfirm} disabled={busy}>
          {busy ? <Spinner /> : confirmLabel}
        </Button>
      </div>
    </Sheet>
  )
}

// Xem ảnh minh chứng ngay trong trang bằng link tạm 1 giờ.
export function PhotoView({ path, onClose }) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const box = useRef(null)

  useEffect(() => {
    if (!path) return
    let live = true
    setUrl('')
    setFailed(false)
    photoUrl(path).then((u) => {
      if (!live) return
      if (u) setUrl(u)
      else setFailed(true)
    })
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      live = false
      document.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path])

  useEffect(() => {
    if (!path || !box.current || reduceMotion()) return
    const ctx = gsap.context(() => {
      gsap.from('[data-photo-backdrop]', { opacity: 0, duration: 0.2, ease: 'power1.out' })
      gsap.from('[data-photo-panel]', {
        scale: 0.94,
        opacity: 0,
        duration: 0.3,
        ease: 'power3.out',
      })
    }, box)
    return () => ctx.revert()
  }, [path])

  if (!path) return null

  return (
    <div ref={box} className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <button
        aria-label="Đóng"
        onClick={onClose}
        data-photo-backdrop
        className="absolute inset-0 bg-ink/70 backdrop-blur-sm"
      />
      <div data-photo-panel className="relative flex w-full max-w-3xl flex-col gap-2">
        {url ? (
          <img
            src={url}
            alt="Ảnh minh chứng"
            className="mx-auto max-h-[78vh] w-auto max-w-full rounded-xl object-contain shadow-pop"
          />
        ) : failed ? (
          <p className="rounded-xl bg-surface px-4 py-6 text-center text-sm text-soft">
            Không mở được ảnh
          </p>
        ) : (
          <div className="grid h-56 place-items-center rounded-xl bg-surface/90">
            <Spinner className="text-brand" />
          </div>
        )}
        <div className="flex justify-center">
          <button
            onClick={onClose}
            className="rounded-lg bg-surface px-4 py-2 text-sm font-semibold text-ink shadow-[var(--shadow-card)] transition hover:bg-paper-deep"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  )
}

export function Empty({ children }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-surface/70 px-4 py-10 text-center text-sm text-soft">
      {children}
    </div>
  )
}

export function Alert({ children }) {
  if (!children) return null
  return (
    <p className="mb-3 flex items-start gap-2 rounded-lg border border-brand/15 bg-brand-weak px-3 py-2 text-sm font-medium text-brand">
      {children}
    </p>
  )
}

export function Spinner({ className = '' }) {
  return (
    <span
      role="status"
      aria-label="Đang tải"
      className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
    />
  )
}
