/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { lightToken, type Token } from './fridgeShape'
import { resolveTheme } from './theme'

/** index.css 를 읽어 밝은(@theme)·어두운·밝은 섬(keep-light) 토큰 표를 만든다 */
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const block = (start: string) => {
  const i = css.indexOf(start)
  if (i < 0) throw new Error(`index.css 에 ${start} 가 없어요`)
  return css.slice(i, css.indexOf('\n}', i))
}
const colors = (text: string) =>
  Object.fromEntries([...text.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2].toLowerCase()]))

const light = colors(block('@theme {'))
const dark = colors(block(":root[data-theme='dark'] {"))
const island = colors(block(":root[data-theme='dark'] .keep-light {"))

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

/** 화면에 글자로 올라가는 조합 [글자, 바탕] */
const TEXT_PAIRS: [string, string][] = [
  ['ink', 'bg'],
  ['ink', 'surface'],
  ['ink', 'sunken'],
  ['muted', 'surface'],
  ['muted', 'sunken'],
  ['muted', 'bg'],
  ['accent', 'surface'],
  ['accent', 'bg'],
  ['accent', 'accent-soft'],
  ['expired', 'surface'],
  ['expired', 'expired-soft'],
  ['urgent', 'surface'],
  ['urgent', 'urgent-soft'],
  ['soon', 'surface'],
  ['soon', 'soon-soft'],
  ['on-accent', 'accent'],
  ['on-accent', 'accent-strong'],
  ['on-accent', 'urgent'],
  ['on-ink', 'ink'],
  ['accent-soft', 'ink'],
  ['ink', 'raised'],
]

/** 종이에만 쓰고 어두운 화면에서도 바꾸지 않는 색 */
const SAME_IN_DARK = ['festive-blue']

describe('어두운 화면 토큰', () => {
  it('밝은 토큰마다 어두운 짝이 있다', () => {
    const missing = Object.keys(light).filter((k) => !SAME_IN_DARK.includes(k) && !dark[k])
    expect(missing).toEqual([])
  })

  it('어두운 화면의 글자 조합은 모두 4.5:1 이상', () => {
    const low = TEXT_PAIRS.map(([fg, bg]) => [fg, bg, contrast(dark[fg], dark[bg])] as const).filter(
      ([, , c]) => c < 4.5,
    )
    expect(low).toEqual([])
  })

  it('밝은 섬은 surface 만 빼고 밝은 화면 값 그대로', () => {
    for (const [k, v] of Object.entries(island)) {
      if (k === 'surface') continue
      expect(v, k).toBe(light[k])
    }
  })

  it('밝은 섬 위 종이(어두운 화면 메모 색)에 먹색 글자가 또렷하다', () => {
    for (const paper of ['note-yellow', 'note-pink', 'note-mint', 'note-sky']) {
      expect(contrast(island.ink, dark[paper]), paper).toBeGreaterThan(10)
    }
  })

  it('3D 가 쓰는 밝은 값(lightToken)은 index.css @theme 와 같다', () => {
    for (const k of Object.keys(light)) {
      const v = lightToken(k as Token) as string | undefined
      if (v) expect(v, k).toBe(light[k])
    }
  })
})

describe('resolveTheme', () => {
  it('자동은 기기 설정, 밝게·어둡게는 그대로', () => {
    expect(resolveTheme('auto', true)).toBe('dark')
    expect(resolveTheme('auto', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
})
