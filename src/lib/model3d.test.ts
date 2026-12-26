import { describe, expect, it } from 'vitest'
import { foodModelOfName, needsLabel, pickModel } from './model3d'

describe('foodModelOfName (이름 → 식품 모형)', () => {
  it.each([
    ['딸기', 'strawberry'], ['설향딸기', 'strawberry'], ['귤', 'tangerine'], ['한라봉', 'tangerine'], ['키위', 'kiwi'], ['골드키위', 'kiwi'],
    ['고구마', 'sweet-potato'], ['호박고구마', 'sweet-potato'], ['감자', 'potato'], ['상추', 'lettuce'], ['깻잎', 'lettuce'], ['쌈채소', 'lettuce'],
    ['배추', 'cabbage'], ['블루베리', 'blueberry'],
  ])('%s → %s', (name, model) => expect(foodModelOfName(name)).toBe(model))

  it('가공품은 원재료 모형으로 그리지 않는다', () => {
    for (const n of ['딸기잼', '오렌지주스', '쌈장', '깻잎장아찌', '시금치나물']) expect(foodModelOfName(n)).toBeNull()
    expect(foodModelOfName('딸기우유')).toBe('milk')
  })
})

describe('needsLabel (이모지 이름표)', () => {
  it('전용 모형은 없이, 용기·기본 도형·통에 담긴 것은 있게', () => {
    expect(needsLabel(pickModel('딸기', 'loose', false))).toBe(false)
    expect(needsLabel(pickModel('딸기', 'tub', true))).toBe(true)
    expect(needsLabel(pickModel('김치', 'tub', false))).toBe(true)
    expect(needsLabel(null)).toBe(true)
  })
})
