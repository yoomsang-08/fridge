import { describe, expect, it } from 'vitest'
import { item } from '../test/factories'
import { itemsBehindDoor, shapeOf } from './fridgeShape'
import type { Compartment, Fridge } from './types'

const shape = shapeOf({ template: 'samsung-rf85-4door' } as Fridge)
const comp = (section: string, layout: Compartment['layout']) => ({ id: 'c', section, layout }) as Compartment
const items = ['a', 'b', 'c', 'd', 'e'].map((name) => item({ name }))
const perDoor = (c: Compartment, list = items) => shape.doors.map((d) => itemsBehindDoor(shape, d, c, list).length)

describe('itemsBehindDoor (닫힌 문에 적는 개수)', () => {
  it('두 문에 걸친 선반의 식품은 한 번만 센다', () => {
    const n = perDoor(comp('main', { x: 0.03, y: 0.02, w: 0.94, h: 0.135 }))
    expect(n).toEqual([3, 2, 0, 0])
  })
  it('한 개뿐이면 한쪽 문에만, 없으면 0', () => {
    const c = comp('main', { x: 0.03, y: 0.02, w: 0.94, h: 0.135 })
    expect(perDoor(c, items.slice(0, 1))).toEqual([1, 0, 0, 0])
    expect(perDoor(c, [])).toEqual([0, 0, 0, 0])
  })
  it('한 문 뒤에만 있는 서랍과 문 포켓은 그 문에 전부', () => {
    expect(perDoor(comp('bin', { x: 0.53, y: 0.41, w: 0.44, h: 0.125 }))).toEqual([0, 5, 0, 0])
    expect(perDoor(comp('door-left', { x: 0, y: 0.6, w: 0.5, h: 0.09 }))).toEqual([0, 0, 5, 0])
  })
})
