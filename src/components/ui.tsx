import { useEffect, useState } from 'react'
import { cx } from '../lib/cx'
import { onEggToast } from '../lib/eggToast'
import { onToast, type ToastMsg } from '../lib/toast'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'

/** 화면 공통 부품. 색은 index.css 의 디자인 토큰만 쓴다 */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent active:bg-accent-strong',
  secondary: 'bg-accent-soft text-accent active:brightness-95',
  ghost: 'bg-sunken text-ink active:brightness-95',
  danger: 'bg-expired-soft text-expired active:brightness-95',
}

export function Button({
  variant = 'primary',
  size = 'lg',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'md' | 'lg' }) {
  return (
    <button
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-2xl font-bold transition disabled:opacity-40',
        size === 'lg' ? 'h-[3.25rem] px-5 text-[15px]' : 'h-11 px-4 text-sm',
        BUTTON_VARIANT[variant],
        className,
      )}
    />
  )
}

/** '어른' / '아이' 작은 태그. 어른은 무채색, 아이는 포인트 색 */
export function WhoTag({ who }: { who: 'adult' | 'kid' }) {
  return (
    <span
      className={cx(
        'shrink-0 rounded-full px-1.5 py-px text-[11px] leading-4 font-bold',
        who === 'kid' ? 'bg-accent-soft text-accent' : 'bg-sunken text-muted',
      )}
    >
      {who === 'kid' ? '아이' : '어른'}
    </span>
  )
}

/** 선택 칩. tone="suggest" 는 자동완성처럼 '눌러서 채우기' 용 */
export function Chip({
  active = false,
  tone = 'default',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; tone?: 'default' | 'suggest' }) {
  return (
    <button
      {...props}
      className={cx(
        'inline-flex h-9 shrink-0 sm:h-11 items-center gap-1 rounded-full border px-3.5 text-sm whitespace-nowrap transition',
        tone === 'suggest'
          ? 'border-transparent bg-accent-soft font-semibold text-accent'
          : active
            ? 'border-ink bg-ink font-semibold text-on-ink'
            : 'border-line bg-surface text-ink active:bg-sunken',
        className,
      )}
    />
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (v: T) => void
  className?: string
}) {
  return (
    <div className={cx('flex shrink-0 rounded-xl bg-sunken p-[3px] text-sm', className)} role="tablist">
      {options.map(([v, label]) => (
        <button
          key={v}
          role="tab"
          aria-selected={value === v}
          onClick={() => onChange(v)}
          className={cx(
            'min-h-10 rounded-[9px] px-3 py-1.5 transition sm:min-h-11 sm:px-4',
            value === v ? 'bg-raised font-bold text-ink shadow-card' : 'text-muted',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('rounded-card bg-surface shadow-card', className)}>{children}</div>
}

export function Field({ label, aside, children }: { label: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-bold text-muted">{label}</h3>
        {aside}
      </div>
      {children}
    </section>
  )
}

/** 16px 이상이라 iOS 에서 확대되지 않는다 */
export function TextInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cx(
        'h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base outline-none transition placeholder:text-faint',
        'focus:border-accent focus:ring-4 focus:ring-accent-soft',
        className,
      )}
    />
  )
}

/** className 에 글자색(text-색)이 있는지. 크기(text-sm 등)와 정렬(text-left 등)은 색이 아니다 */
const hasTextColor = (c?: string) => /(^|\s)text-(?!xs\b|sm\b|base\b|lg\b|\d*xl\b|left\b|center\b|right\b|justify\b|start\b|end\b|\[)/.test(c ?? '')

export function IconButton({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cx(
        'grid h-10 w-10 shrink-0 place-items-center rounded-xl transition active:bg-sunken sm:h-11 sm:w-11',
        // 기본 색은 따로 준 색이 없을 때만 (CSS 순서상 text-muted 가 이기는 문제)
        !hasTextColor(className) && 'text-muted',
        className,
      )}
    />
  )
}

/** 켜고 끄는 스위치. 트랙 44×26, 켜짐은 accent */
export function Switch({
  checked,
  onChange,
  disabled,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> & { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      {...props}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative h-[26px] w-11 shrink-0 rounded-full transition disabled:opacity-40',
        checked ? 'bg-accent' : 'bg-sunken',
      )}
    >
      <span
        className={cx(
          'absolute top-[3px] left-[3px] h-5 w-5 rounded-full bg-white shadow-card transition-transform motion-reduce:transition-none',
          checked && 'translate-x-[18px]',
        )}
      />
    </button>
  )
}

/** 써니사이드업 팀 이스터에그: 로고를 연달아 누르면 잠깐 나오는 반숙 달걀 */
export function SunnyEgg({ size = 36 }: { size?: number }) {
  return (
    <span className="grid shrink-0 animate-[egg-pop_400ms_cubic-bezier(.3,1.6,.5,1)] place-items-center" aria-hidden>
      <svg width={size} height={size} viewBox="0 0 48 48">
        <path
          d="M24 4c7 0 9 6 14 8s7 8 5 14-2 12-9 15-12 2-17 0S5 35 4 28s3-11 6-15 7-9 14-9Z"
          fill="#fff"
          stroke="var(--color-line)"
          strokeWidth="1.5"
        />
        <circle cx="23" cy="24" r="9" fill="#f6c343" />
        <circle cx="20" cy="21" r="2.5" fill="#fff" opacity=".7" />
      </svg>
    </span>
  )
}

/** 앱 로고: 초록 바탕의 냉장고, 문에 반숙 달걀 자석. public/favicon.svg 와 같은 그림 */
export function Logo({ size = 36 }: { size?: number }) {
  return (
    <span
      className="keep-light grid shrink-0 place-items-center overflow-hidden rounded-[30%] bg-accent"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg width={size} height={size} viewBox="0 0 1024 1024">
        <rect x="322" y="200" width="380" height="624" rx="82" fill="#fff" />
        <rect x="322" y="452" width="380" height="22" fill="var(--color-accent)" />
        <rect x="390" y="290" width="28" height="100" rx="14" fill="var(--color-accent)" />
        <rect x="390" y="540" width="28" height="150" rx="14" fill="var(--color-accent)" />
        <path
          transform="translate(570 640) scale(5.4) translate(-24 -24) rotate(-12 24 24)"
          d="M24 4c7 0 9 6 14 8s7 8 5 14-2 12-9 15-12 2-17 0S5 35 4 28s3-11 6-15 7-9 14-9Z"
          fill="#fdf6e3"
          stroke="var(--color-line)"
          strokeWidth="1.5"
        />
        <circle cx="564" cy="642" r="50" fill="#f6c343" />
      </svg>
    </span>
  )
}

/** 이스터에그 한 줄. 화면 위쪽에 3초 떴다가 사라지고, 누름은 통과 */
export function EggToast() {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    let timer = 0
    const off = onEggToast((t) => {
      setText(t)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setText(null), 3000)
    })
    return () => {
      off()
      window.clearTimeout(timer)
    }
  }, [])
  if (!text) return null
  return (
    <p
      role="status"
      className="pointer-events-none fixed inset-x-0 top-[calc(4.75rem+env(safe-area-inset-top))] z-[60] mx-auto w-fit max-w-[calc(100%-2rem)] animate-[sheet-up_200ms_ease-out] rounded-xl bg-accent-soft px-4 py-2 text-center text-sm font-semibold break-keep text-accent shadow-card"
    >
      {text}
    </p>
  )
}

/**
 * 되돌리기 토스트. 시트(z-40, 어두운 막)가 열려 있으면 막 위(z-60)·화면 위쪽에 또렷하게 띄워
 * 시트 버튼을 가리지 않고 어둡게 눌리지도 않는다.
 */
export function ToastHost({ aboveFab = false }: { aboveFab?: boolean }) {
  const [t, setT] = useState<(ToastMsg & { over: boolean }) | null>(null)
  useEffect(() => {
    let timer = 0
    const off = onToast((m) => {
      setT({ ...m, over: !!document.querySelector('[role="dialog"]') })
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setT(null), m.ms ?? 4000)
    })
    return () => {
      off()
      window.clearTimeout(timer)
    }
  }, [])
  if (!t) return null
  return (
    <div
      role="status"
      className={cx(
        'fixed inset-x-4 z-[60] mx-auto flex max-w-md animate-[sheet-up_200ms_ease-out] items-center gap-3 rounded-2xl bg-ink pr-2 pl-4 text-sm text-on-ink shadow-card',
        !t.over && 'py-2',
        t.over
          ? 'top-[calc(0.25rem+env(safe-area-inset-top))] py-1'
          : cx(
              aboveFab ? 'bottom-[calc(9.75rem+env(safe-area-inset-bottom))] sm:bottom-24' : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))] sm:bottom-8',
              'lg:left-[calc(var(--spacing-rail)+1rem)]',
            ),
      )}
    >
      <span className="min-w-0 flex-1 break-keep">{t.text}</span>
      {t.action && (
        <button
          className="h-9 shrink-0 rounded-xl px-3 font-bold text-accent-soft active:bg-on-ink/10"
          onClick={() => {
            const a = t.action
            setT(null)
            a?.onClick()
          }}
        >
          {t.action.label}
        </button>
      )}
    </div>
  )
}
