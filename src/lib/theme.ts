import { useSyncExternalStore } from 'react'

/**
 * 화면 밝기: 자동(기기 설정 따라) / 밝게 / 어둡게. 이 기기에만 저장한다.
 * 첫 화면이 번쩍이지 않게 index.html 의 작은 스크립트가 같은 규칙으로 먼저 <html data-theme> 를 정한다.
 */
export type ThemePref = 'auto' | 'light' | 'dark'
export type Theme = 'light' | 'dark'

export const THEME_KEY = 'fridge-theme'
export const THEME_OPTIONS = [
  ['auto', '자동'],
  ['light', '밝게'],
  ['dark', '어둡게'],
] as const satisfies readonly (readonly [ThemePref, string])[]

/** 브라우저 주소창·상태 표시줄 색 (index.css 의 bg 토큰과 같게) */
const BAR_COLOR: Record<Theme, string> = { light: '#f3f5f2', dark: '#0f1412' }

const listeners = new Set<() => void>()
const media =
  typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY)
    return v === 'light' || v === 'dark' ? v : 'auto'
  } catch {
    return 'auto'
  }
}

let pref: ThemePref = readPref()

export function resolveTheme(p: ThemePref, systemDark: boolean): Theme {
  return p === 'auto' ? (systemDark ? 'dark' : 'light') : p
}

let theme: Theme = resolveTheme(pref, !!media?.matches)

function apply() {
  const next = resolveTheme(pref, !!media?.matches)
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = next
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[next])
  }
  theme = next
  listeners.forEach((l) => l())
}

media?.addEventListener('change', () => pref === 'auto' && apply())
if (typeof document !== 'undefined') apply()

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export function setThemePref(p: ThemePref) {
  pref = p
  try {
    if (p === 'auto') localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, p)
  } catch {
    /* 저장하지 못해도 이번에는 바뀐다 */
  }
  apply()
}

/** 설정에서 고른 값 (자동/밝게/어둡게) */
export function useThemePref(): ThemePref {
  return useSyncExternalStore(
    subscribe,
    () => pref,
    () => 'auto',
  )
}

/** 지금 실제로 보이는 밝기. 3D 처럼 CSS 를 못 쓰는 곳에서 쓴다 */
export function useTheme(): Theme {
  return useSyncExternalStore(
    subscribe,
    () => theme,
    () => 'light',
  )
}
