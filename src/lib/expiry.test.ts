import { describe, expect, it } from 'vitest'
import { BASE } from '../test/factories'
import { addDays, addMonths, daysLeft, dDayLabel, expiryLabel, expiryLevel, toDateString } from './expiry'

describe('expiry', () => {
  it('toDateString 은 0을 채운다', () => {
    expect(toDateString(new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('daysLeft: 오늘 0, 내일 1, 어제 -1, 없으면 null', () => {
    expect(daysLeft('2026-12-08', BASE)).toBe(0)
    expect(daysLeft('2026-12-09', BASE)).toBe(1)
    expect(daysLeft('2026-12-07', BASE)).toBe(-1)
    expect(daysLeft(null, BASE)).toBeNull()
  })

  it('daysLeft: 연말·윤년 경계', () => {
    expect(daysLeft('2027-01-01', BASE)).toBe(24)
    expect(daysLeft('2028-03-01', new Date(2028, 1, 28))).toBe(2) // 2028 은 윤년
  })

  it('expiryLevel 경계: 지남/3일/7일', () => {
    const lv = (d: string | null) => expiryLevel(d, BASE)
    expect(lv('2026-12-07')).toBe('expired')
    expect(lv('2026-12-08')).toBe('urgent')
    expect(lv('2026-12-11')).toBe('urgent') // D-3
    expect(lv('2026-12-12')).toBe('soon') // D-4
    expect(lv('2026-12-15')).toBe('soon') // D-7
    expect(lv('2026-12-16')).toBe('ok') // D-8
    expect(lv(null)).toBe('none')
  })

  it('라벨', () => {
    expect(dDayLabel('2026-12-08', BASE)).toBe('D-DAY')
    expect(dDayLabel('2026-12-11', BASE)).toBe('D-3')
    expect(dDayLabel('2026-12-06', BASE)).toBe('D+2')
    expect(dDayLabel(null, BASE)).toBe('기한 없음')
    expect(expiryLabel('2026-12-08', BASE)).toBe('오늘까지')
    expect(expiryLabel('2026-12-09', BASE)).toBe('내일까지')
    expect(expiryLabel('2026-12-11', BASE)).toBe('3일 남음')
    expect(expiryLabel('2026-12-06', BASE)).toBe('2일 지남')
  })

  it('addDays: 달·해 넘김과 음수', () => {
    expect(addDays(30, BASE)).toBe('2027-01-07')
    expect(addDays(-8, BASE)).toBe('2026-11-30')
    expect(addDays(0, BASE)).toBe('2026-12-08')
  })

  it('addMonths', () => {
    expect(addMonths(1, BASE)).toBe('2027-01-08')
    expect(addMonths(12, BASE)).toBe('2027-12-08')
  })

  it('addMonths: 말일 넘침은 다음 달로 넘어간다 (현재 동작 기록)', () => {
    // 1/31 + 1개월 = 2/31 → JS Date 가 3/3 으로 넘긴다. 바뀌면 알 수 있게 고정해 둔다
    expect(addMonths(1, new Date(2026, 0, 31))).toBe('2026-03-03')
  })
})
