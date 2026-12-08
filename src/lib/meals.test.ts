import { describe, expect, it } from 'vitest'
import { BASE, meal } from '../test/factories'
import {
  frequentMenus, hasEgg, mealKey, mealMap, mealText, mealWeek, mondayOf, plannedDayText, plannedTotal, plannedUses,
  usedAmounts, weekName, fmtQty,
} from './meals'

describe('usedAmounts', () => {
  it('양을 정한(0보다 큰 숫자) 식품만 남긴다', () => {
    expect(usedAmounts(['a', 'b', 'c', 'd'], { a: 2, b: 0, c: -1, d: 0.5 })).toEqual({ a: 2, d: 0.5 })
  })
  it('고르지 않은 식품의 양은 버린다', () => {
    expect(usedAmounts(['a'], { a: 1, z: 9 })).toEqual({ a: 1 })
  })
  it('amounts 가 없거나 숫자가 아니면 빈 객체', () => {
    expect(usedAmounts(['a'])).toEqual({})
    expect(usedAmounts(['a'], { a: NaN })).toEqual({}) // NaN > 0 은 false
    expect(usedAmounts(['a'], { a: '2' as unknown as number })).toEqual({})
  })
})

describe('mealWeek / mondayOf', () => {
  it('월요일부터 7일, 오늘 표시', () => {
    const w = mealWeek(0, BASE)
    expect(w).toHaveLength(7)
    expect(w[0]).toMatchObject({ date: '2026-12-07', dow: 0, month: 12, day: 7, isToday: false })
    expect(w[1]).toMatchObject({ date: '2026-12-08', dow: 1, isToday: true })
    expect(w[6].date).toBe('2026-12-13')
    expect(w.filter((d) => d.isToday)).toHaveLength(1)
  })
  it('지난 주·다음 주는 7일씩 이동하고 오늘 표시가 없다', () => {
    expect(mealWeek(-1, BASE)[0].date).toBe('2026-11-30')
    expect(mealWeek(1, BASE)[0].date).toBe('2026-12-14')
    expect(mealWeek(1, BASE).some((d) => d.isToday)).toBe(false)
  })
  it('달·해가 바뀌는 주', () => {
    const w = mealWeek(1, new Date(2026, 11, 28)) // 12/28(월) 다음 주 = 1/4
    expect(w[0].date).toBe('2027-01-04')
    expect(w[0]).toMatchObject({ month: 1, day: 4 })
  })
  it('일요일은 그 주의 마지막 날(월요일은 6일 전)', () => {
    expect(mondayOf(new Date(2026, 11, 13)).getDate()).toBe(7)
    expect(mondayOf(new Date(2026, 11, 14)).getDate()).toBe(14)
  })
  it('weekName', () => {
    expect([0, 1, -1, -3, 3].map(weekName)).toEqual(['이번 주', '다음 주', '지난 주', '3주 전', '3주 뒤'])
  })
})

describe('plannedUses', () => {
  const meals = [
    meal({ plan_date: '2026-12-09', slot: 'dinner', menu: '카레', item_ids: ['a', 'b'], item_uses: { a: 2 } }),
    meal({ plan_date: '2026-12-08', slot: 'dinner', menu: '국', kid_menu: '죽', item_ids: ['a'] }),
    meal({ plan_date: '2026-12-08', slot: 'breakfast', menu: '토스트', item_ids: ['a'], item_uses: { a: 1 } }),
    meal({ plan_date: '2026-12-07', slot: 'lunch', menu: '어제', item_ids: ['a'] }),
    meal({ plan_date: '2026-12-10', slot: 'lunch', menu: '재료없음' }),
    meal({ plan_date: '2026-12-10', slot: 'dinner', menu: 'null재료', item_ids: null }),
  ]
  const uses = plannedUses(meals, BASE)

  it('지난 날짜는 빼고, 오늘 포함', () => {
    expect(uses.get('a')!.map((u) => u.menu)).not.toContain('어제')
    expect(uses.get('a')).toHaveLength(3)
  })
  it('날짜순, 같은 날은 끼니 순(아침<저녁)', () => {
    expect(uses.get('a')!.map((u) => `${u.date}|${u.slot}`)).toEqual([
      '2026-12-08|breakfast', '2026-12-08|dinner', '2026-12-09|dinner',
    ])
  })
  it('어른·아이 메뉴를 " / " 로 잇는다', () => {
    expect(uses.get('a')![1].menu).toBe('국 / 죽')
  })
  it('양을 정한 끼니에만 qty', () => {
    const a = uses.get('a')!
    expect(a[0].qty).toBe(1)
    expect('qty' in a[1]).toBe(false)
    expect(a[2].qty).toBe(2)
    expect('qty' in uses.get('b')![0]).toBe(false)
  })
  it('재료 없는 끼니는 어느 식품에도 안 들어간다', () => {
    expect([...uses.keys()].sort()).toEqual(['a', 'b'])
  })
  it('plannedTotal: 양을 정한 것만 합산, undefined 는 0', () => {
    expect(plannedTotal(uses.get('a'))).toBe(3)
    expect(plannedTotal(undefined)).toBe(0)
  })
})

describe('식단 보조 함수', () => {
  it('mealMap/mealKey', () => {
    const m = meal({ plan_date: '2026-12-08', slot: 'lunch', menu: 'x' })
    expect(mealMap([m]).get(mealKey('2026-12-08', 'lunch'))).toBe(m)
  })
  it('mealText 는 공백을 다듬고 없으면 빈 문자열', () => {
    expect(mealText(undefined)).toEqual({ adult: '', kid: '' })
    expect(mealText(meal({ plan_date: 'd', slot: 'lunch', menu: ' 밥 ', kid_menu: null }))).toEqual({ adult: '밥', kid: '' })
  })
  it('frequentMenus: 많이 적은 순, 동률은 가나다, 아이 메뉴도 센다', () => {
    const ms = [
      meal({ plan_date: '1', slot: 'lunch', menu: '김밥', kid_menu: '주먹밥' }),
      meal({ plan_date: '2', slot: 'lunch', menu: '김밥' }),
      meal({ plan_date: '3', slot: 'lunch', menu: '라면', kid_menu: '주먹밥' }),
      meal({ plan_date: '4', slot: 'lunch', menu: '  ' }),
    ]
    expect(frequentMenus(ms)).toEqual(['김밥', '주먹밥', '라면'])
    expect(frequentMenus(ms, 1)).toEqual(['김밥'])
  })
  it('hasEgg', () => {
    expect(hasEgg('계란말이')).toBe(true)
    expect(hasEgg('써니사이드업')).toBe(true)
    expect(hasEgg('김밥')).toBe(false)
  })
  it('plannedDayText', () => {
    expect(plannedDayText('2026-12-08', BASE)).toBe('오늘')
    expect(plannedDayText('2026-12-09', BASE)).toBe('내일')
    expect(plannedDayText('2026-12-14', BASE)).toBe('12월 14일(월)')
    expect(plannedDayText('2026-12-13', BASE)).toBe('12월 13일(일)')
  })
  it('fmtQty 는 소수 오차를 없앤다', () => {
    expect(fmtQty(0.1 + 0.2)).toBe('0.3')
    expect(fmtQty(2)).toBe('2')
  })
})
