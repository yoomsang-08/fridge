import { describe, expect, it } from 'vitest'
import { BASE, item } from '../test/factories'
import { addDays } from './expiry'
import { ingredientOf, KIND_LABEL, RECIPES, soonItems, STAPLES, suggestRecipes, UP_BONUS } from './recipes'

const exp = (days: number) => addDays(days, BASE)
const suggest = (items: ReturnType<typeof item>[], opts: Parameters<typeof suggestRecipes>[1] = {}) =>
  suggestRecipes(items, { base: BASE, ...opts })
const find = (list: ReturnType<typeof suggest>, name: string) => list.find((s) => s.recipe.name === name)

describe('ingredientOf (식품 이름 → 재료 이름)', () => {
  it.each([
    ['서울우유 1L', '우유'],
    ['굴소스', '굴소스'], // '굴' 규칙보다 위
    ['계란 30구', '계란'],
    ['달걀', '계란'],
    ['대파', '대파'],
    ['쪽파', '쪽파'],
    ['다진마늘', '마늘'],
    ['삼겹살', '돼지고기'],
    ['대패삼겹살', '돼지고기'],
    ['돼지갈비', '돼지고기'],
    ['소고기 국거리', '소고기'],
    ['쇠고기', '소고기'],
    ['닭가슴살', '닭고기'],
    ['배추김치', '김치'],
    ['알배추', '배추'],
    ['조선무', '무'],
    ['참치캔', '참치'],
    ['참치액', '액젓'], // 참치 규칙보다 위
    ['연두부', '두부'],
    ['순두부', '순두부'], // 두부 규칙보다 위
    ['햇반', '밥'],
    ['방울토마토', '토마토'],
    ['청양고추', '고추'],
    ['조미김', '김'],
    ['스팸', '햄'],
    ['맛살', '게맛살'],
    ['크림치즈', '치즈'],
    ['플레인요거트', '요거트'],
  ])('%s → %s', (name, want) => expect(ingredientOf(name)).toBe(want))

  it.each(['딸기잼', '토마토소스', '오렌지주스', '감자칩', '가지볶음', '복숭아'])(
    '%s 는 요리 재료로 보지 않는다(가공품·모르는 식품)',
    (name) => expect(ingredientOf(name)).toBeNull(),
  )

  it('앞뒤 공백은 무시', () => expect(ingredientOf('  두부 ')).toBe('두부'))
  it('빈 문자열은 null', () => expect(ingredientOf('')).toBeNull())

  // 아래는 테스트로 드러난 어긋남. 기능 코드는 이 PR 에서 안 고치므로 todo 로만 남긴다 (PR 설명 참고)
  it.todo("굴비 → '흰살생선' 이어야 하는데 '굴' 로 읽힌다 (/^굴/ 규칙)")
  it.todo("'생굴 1봉' 처럼 굴 뒤에 글자가 붙으면 굴로 못 읽는다 (/굴$/ 규칙)")
  it.todo("양상추 → '샐러드채소' 규칙이 '쌈채소' 의 '상추' 에 먼저 걸려 닿지 않는다")
  it.todo("소갈비·LA갈비 → '소고기' (갈비 규칙이 돼지갈비만 있다)")
  it.todo("묵은지 → '김치'")
})

describe('요리 표(RECIPES) 무결성', () => {
  it('요리가 있고 이름이 겹치지 않는다', () => {
    expect(RECIPES.length).toBeGreaterThan(100)
    const names = RECIPES.map((r) => r.name)
    expect(new Set(names).size).toBe(names.length)
  })
  it('종류는 정해진 값이고 꼭 필요한 재료가 하나 이상', () => {
    for (const r of RECIPES) {
      expect(Object.keys(KIND_LABEL), r.name).toContain(r.kind)
      expect(r.need.length, r.name).toBeGreaterThan(0)
    }
  })
})

describe('soonItems', () => {
  it('7일 안(오늘 포함)만, 급한 순', () => {
    const list = soonItems(
      [
        item({ name: '가', expiry_date: exp(7) }),
        item({ name: '나', expiry_date: exp(0) }),
        item({ name: '다', expiry_date: exp(8) }),
        item({ name: '라', expiry_date: exp(-1) }),
        item({ name: '마', expiry_date: null }),
        item({ name: '바', expiry_date: exp(3) }),
      ],
      BASE,
    )
    expect(list.map((x) => x.item.name)).toEqual(['나', '바', '가'])
    expect(list.map((x) => x.days)).toEqual([0, 3, 7])
  })
  it('다 먹은·버린 식품은 뺀다', () => {
    expect(soonItems([item({ name: '가', expiry_date: exp(1), status: 'consumed' }), item({ name: '나', expiry_date: exp(1), status: 'discarded' })], BASE)).toEqual([])
  })
  it('같은 날은 이름 가나다순', () => {
    const list = soonItems([item({ name: '나', expiry_date: exp(2) }), item({ name: '가', expiry_date: exp(2) })], BASE)
    expect(list.map((x) => x.item.name)).toEqual(['가', '나'])
  })
})

describe('suggestRecipes', () => {
  const kimchi = item({ id: 'k', name: '배추김치', expiry_date: exp(1) })
  const pork = item({ id: 'p', name: '삼겹살', expiry_date: exp(2) })

  it('임박 식품이 없으면 빈 목록', () => {
    expect(suggest([item({ name: '배추김치', expiry_date: exp(20) }), item({ name: '삼겹살' })])).toEqual([])
    expect(suggest([])).toEqual([])
  })

  it('기한이 지난 식품만 있어도 추천하지 않는다', () => {
    expect(suggest([item({ name: '배추김치', expiry_date: exp(-1) })])).toEqual([])
  })

  it('임박 재료를 쓰는 요리를 고르고, 어떤 식품이 어떤 재료를 맡았는지 알려 준다', () => {
    const s = find(suggest([kimchi, pork]), '돼지고기 김치찌개')!
    expect(s).toBeDefined()
    expect(s.missing).toEqual([])
    expect(s.used.map((u) => [u.item.id, u.key]).sort()).toEqual([['k', '김치'], ['p', '돼지고기']])
    expect(s.used.map((u) => u.days)).toEqual([1, 2]) // 급한 순
  })

  it('모든 추천은 임박 식품을 하나 이상 쓰고, 모자란 재료는 최대 하나', () => {
    for (const s of suggest([kimchi, pork, item({ name: '두부', expiry_date: exp(4) })])) {
      expect(s.used.length).toBeGreaterThan(0)
      expect(s.missing.length).toBeLessThanOrEqual(1)
    }
  })

  it('점수 내림차순', () => {
    // diversify 가 같은 조합을 뒤로 미루므로 엄격한 정렬은 아니다. 맨 앞은 전체 최고점이어야 한다
    const list = suggest([kimchi, pork])
    const top = Math.max(...list.map((s) => s.score))
    expect(list[0].score).toBe(top)
  })

  it('기본 재료(STAPLES)는 없어도 모자란 재료로 치지 않는다', () => {
    const list = suggest([item({ name: '배추김치', expiry_date: exp(1) })])
    const s = find(list, '김치 계란말이')! // 김치 + 계란(기본 재료)
    expect(s).toBeDefined()
    expect(s.missing).toEqual([])
    expect(STAPLES.has('계란')).toBe(true)
  })

  it('필수 재료가 하나 모자라면 missing 에 담아 보여 준다', () => {
    const s = find(suggest([item({ name: '배추김치', expiry_date: exp(1) })]), '김치 두부 두루치기')!
    expect(s.missing).toEqual(['두부'])
  })

  it('필수 재료가 둘 이상 모자라면 뺀다', () => {
    // 김치만 있을 때 필수가 '김치+돼지고기+두부' 같은 요리는 둘이 모자라 나오지 않는다
    const list = suggest([item({ name: '배추김치', expiry_date: exp(1) })])
    expect(find(list, '돼지고기 김치찌개')?.missing).toEqual(['돼지고기'])
    for (const s of list) expect(s.missing.length).toBeLessThanOrEqual(1)
    const need2 = RECIPES.filter((r) => r.name !== '' && r.need.filter((sl) => !sl.some((k) => STAPLES.has(k) || k === '김치')).length >= 2)
    expect(need2.length).toBeGreaterThan(0)
    for (const r of need2) expect(find(list, r.name), r.name).toBeUndefined()
  })

  it('냉장고에 있는(임박 아닌) 재료는 모자란 것으로 안 친다', () => {
    const s = find(suggest([kimchi, item({ name: '두부', expiry_date: exp(30) })]), '김치 두부 두루치기')!
    expect(s.missing).toEqual([])
    expect(s.used.map((u) => u.key)).toEqual(['김치'])
  })

  it('다 먹은 식품은 재고로 치지 않는다', () => {
    const s = find(suggest([kimchi, item({ name: '두부', expiry_date: exp(30), status: 'consumed' })]), '김치 두부 두루치기')!
    expect(s.missing).toEqual(['두부'])
  })

  it('급한 재료일수록 점수가 높다', () => {
    const urgent = find(suggest([item({ name: '배추김치', expiry_date: exp(0) })]), '김치볶음')!
    const slow = find(suggest([item({ name: '배추김치', expiry_date: exp(6) })]), '김치볶음')!
    expect(urgent.score).toBeGreaterThan(slow.score)
  })

  it('싫어요 요리는 뺀다', () => {
    const base = suggest([kimchi, pork])
    expect(find(base, '김치볶음')).toBeDefined()
    expect(find(suggest([kimchi, pork], { reactions: new Map([['김치볶음', 'down']]) }), '김치볶음')).toBeUndefined()
  })

  it('좋아요는 점수를 UP_BONUS 만큼 올린다', () => {
    const a = find(suggest([kimchi, pork]), '김치볶음')!
    const b = find(suggest([kimchi, pork], { reactions: new Map([['김치볶음', 'up']]) }), '김치볶음')!
    expect(b.score - a.score).toBeCloseTo(UP_BONUS)
  })

  it('focusId: 그 식품을 쓰는 요리만', () => {
    const list = suggest([kimchi, pork], { focusId: 'p' })
    expect(list.length).toBeGreaterThan(0)
    for (const s of list) expect(s.used.some((u) => u.item.id === 'p')).toBe(true)
    expect(suggest([kimchi], { focusId: 'nope' })).toEqual([])
  })

  it('같은 입력이면 같은 결과(결정적)', () => {
    const a = suggest([kimchi, pork]).map((s) => s.recipe.name)
    const b = suggest([kimchi, pork]).map((s) => s.recipe.name)
    expect(a).toEqual(b)
  })

  it('입력 배열을 바꾸지 않는다', () => {
    const items = [pork, kimchi]
    suggest(items)
    expect(items.map((i) => i.id)).toEqual(['p', 'k'])
  })

  it('같은 식품이 한 요리에서 두 번 쓰이지 않는다', () => {
    for (const s of suggest([kimchi, pork])) {
      const keys = s.used.map((u) => u.key)
      expect(new Set(keys).size).toBe(keys.length)
    }
  })
})
