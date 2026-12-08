import { describe, expect, it } from 'vitest'
import { item, shop } from '../test/factories'
import { alreadyHave, haveSummary, matchingItems, openCount, parseQty, splitNameQty } from './shopping'

describe('matchingItems', () => {
  const items = [
    item({ id: '1', name: '우유' }),
    item({ id: '2', name: '서울우유 1L' }),
    item({ id: '3', name: '우 유' }),
    item({ id: '4', name: '두부' }),
  ]
  it('같은 이름(공백 무시)이 있으면 그것만', () => {
    expect(matchingItems('우유', items).map((i) => i.id)).toEqual(['1', '3'])
  })
  it('같은 이름이 없으면 부분 일치 후보', () => {
    // 검색어가 식품 이름을 포함하는 경우도 후보 ('서울우유' ⊃ '우유')
    expect(matchingItems('서울우유', items).map((i) => i.id)).toEqual(['1', '2', '3'])
    expect(matchingItems('우유 1', items).map((i) => i.id)).toEqual(['1', '2', '3'])
    expect(matchingItems('우유 2.3L 큰것', [item({ name: '우유' })])).toHaveLength(1) // 식품 이름이 검색어에 포함
  })
  it('한 글자 검색어는 부분 일치를 하지 않는다', () => {
    expect(matchingItems('두', items)).toEqual([])
    expect(matchingItems('우', items)).toEqual([])
  })
  it('빈 이름·공백만 있으면 빈 목록', () => {
    expect(matchingItems('  ', items)).toEqual([])
  })
  it('한 글자 식품 이름은 부분 일치 대상이 아니다', () => {
    expect(matchingItems('무말랭이', [item({ name: '무' })])).toEqual([])
  })
  it('alreadyHave', () => {
    expect(alreadyHave('두부', items)?.id).toBe('4')
    expect(alreadyHave('참치', items)).toBeNull()
  })
})

describe('haveSummary', () => {
  it('없으면 null', () => {
    expect(haveSummary('참치', [item({ name: '우유' })])).toBeNull()
  })
  it('단위별로 합친다', () => {
    const r = haveSummary('우유', [
      item({ id: 'a', name: '우유', quantity: 1, unit: '통' }),
      item({ id: 'b', name: '우유', quantity: 1, unit: '통' }),
      item({ id: 'c', name: '우유', quantity: 500, unit: 'ml' }),
    ])!
    expect(r.amount).toBe('2통 + 500ml')
    expect(r.count).toBe(3)
    expect(r.first.id).toBe('a')
    expect(r.prefix).toBe('')
  })
  it('소수 합 오차를 둥글린다', () => {
    const r = haveSummary('쌀', [item({ name: '쌀', quantity: 0.1, unit: 'kg' }), item({ name: '쌀', quantity: 0.2, unit: 'kg' })])!
    expect(r.amount).toBe('0.3kg')
  })
  it('이름이 한 가지로 다르게 걸리면 prefix 에 실제 이름', () => {
    expect(haveSummary('우유', [item({ name: '서울우유 1L' })])!.prefix).toBe('서울우유 1L ')
  })
  it('이름이 여러 가지면 prefix 없음', () => {
    expect(haveSummary('우유', [item({ name: '서울우유' }), item({ name: '매일우유' })])!.prefix).toBe('')
  })
})

describe('parseQty', () => {
  it.each([
    ['1통', { quantity: 1, unit: '통' }],
    ['2 개', { quantity: 2, unit: '개' }],
    ['0.5kg', { quantity: 0.5, unit: 'kg' }],
    ['3', { quantity: 3, unit: '' }],
    ['3 뭉치', { quantity: 3, unit: '' }], // 모르는 단위는 비운다
  ])('%s', (s, want) => expect(parseQty(s)).toEqual(want))
  it.each([[null], [''], ['많이'], ['0개'], ['0']])('%s → null', (s) => expect(parseQty(s)).toBeNull())
})

describe('splitNameQty', () => {
  it('이름과 수량', () => {
    expect(splitNameQty('우유 2통')).toEqual({ name: '우유', qty: '2통' })
    expect(splitNameQty('  우유   2 통 ')).toEqual({ name: '우유', qty: '2통' })
    expect(splitNameQty('두부 0.5kg')).toEqual({ name: '두부', qty: '0.5kg' })
  })
  it('수량이 없으면 이름만', () => {
    expect(splitNameQty('대파')).toEqual({ name: '대파' })
  })
  it('이름 안의 숫자는 수량이 아니다', () => {
    expect(splitNameQty('2%우유')).toEqual({ name: '2%우유' })
  })
})

describe('openCount', () => {
  it('체크 안 한 것만 센다', () => {
    expect(openCount([shop({ name: 'a' }), shop({ name: 'b', checked: true })])).toBe(1)
  })
})
