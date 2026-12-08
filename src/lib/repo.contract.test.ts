import { beforeEach, describe, expect, it } from 'vitest'
import { fakeSupabase } from '../test/fakeSupabase'
import { createLocalRepo, createSupabaseRepo, type Repo, type Snapshot } from './repo'
import { FRIDGE_TEMPLATES } from './templates'
import { addDays } from './expiry'

/**
 * 같은 조작을 Supabase 구현(가짜 DB)과 체험 모드(localStorage 구현)에 똑같이 시키고,
 * 화면이 보는 결과(Snapshot)가 같은지 본다. 한쪽만 고치고 다른 쪽을 잊는 사고를 막는 용도.
 * id·시각은 구현마다 달라 이름으로 바꿔 비교한다.
 */

// ---- 환경: localStorage 흉내 ----
class MemoryStorage {
  private m = new Map<string, string>()
  getItem(k: string) { return this.m.get(k) ?? null }
  setItem(k: string, v: string) { this.m.set(k, String(v)) }
  removeItem(k: string) { this.m.delete(k) }
  clear() { this.m.clear() }
}

const ME = '나' // 체험 모드의 기본 이름과 맞춘다

function makeRepos(): { name: string; repo: Repo }[] {
  const sb = fakeSupabase({ household: 'h1', displayName: ME })
  return [
    { name: 'supabase', repo: createSupabaseRepo(sb.client, { id: 'h1', name: '집', invite_code: 'x' }) },
    { name: 'local', repo: createLocalRepo() },
  ]
}

/** 식품 id → 이름, 칸 id → 칸 이름 으로 바꿔 구현 간 비교가 되게 */
function view(s: Snapshot) {
  const itemName = new Map([...s.history, ...s.items].map((i) => [i.id, i.name]))
  const compName = new Map(s.compartments.map((c) => [c.id, c.name]))
  const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name)
  return {
    // sort_order 는 비교하지 않는다: 체험 모드는 냉장고마다 0,1,2.. 를 매기고 Supabase 는 기본값 0 (순서는 created_at 이 이어 준다)
    fridges: s.fridges.map((f) => ({ name: f.name, template: f.template })),
    compartments: s.compartments.map((c) => ({ name: c.name, zone: c.zone, section: c.section })).sort(byName),
    items: s.items
      .map((i) => ({ name: i.name, compartment: compName.get(i.compartment_id), quantity: i.quantity, unit: i.unit, expiry: i.expiry_date, status: i.status, opened: i.opened, memo: i.memo }))
      .sort(byName),
    history: s.history.map((i) => ({ name: i.name, status: i.status, quantity: i.quantity })).sort((a, b) => a.name.localeCompare(b.name)),
    meals: s.meals
      .map((m) => ({
        date: m.plan_date,
        slot: m.slot,
        menu: m.menu,
        kid: m.kid_menu ?? null,
        items: (m.item_ids ?? []).map((id) => itemName.get(id) ?? '?'),
        uses: Object.fromEntries(Object.entries(m.item_uses ?? {}).map(([id, n]) => [itemName.get(id) ?? '?', n])),
      }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.slot.localeCompare(b.slot)),
    mealSlots: s.mealSlots,
    shopping: s.shopping
      .map((x) => ({ name: x.name, qty: x.qty, category: x.category, source: x.source, note: x.source_note, checked: x.checked, by: x.added_by, checkedBy: x.checked_by, hasCheckedAt: !!x.checked_at }))
      .sort(byName),
    reactions: s.reactions.map((r) => ({ name: r.recipe_name, reaction: r.reaction, by: r.by_name })).sort((a, b) => a.name.localeCompare(b.name)),
    notes: s.notes.map((n) => ({ body: n.body, color: n.color, read: !!n.read_at })),
    archivedNotes: s.archivedNotes.map((n) => ({ body: n.body, archived: !!n.archived_at })),
    comments: s.comments.map((c) => ({ body: c.body, by: c.author_name })),
  }
}

const tpl = FRIDGE_TEMPLATES[0]
const input = (compartment_id: string, name: string, quantity = 1, extra: object = {}) => ({
  compartment_id, name, category: 'etc', quantity, unit: '개', expiry_date: null, expiry_type: 'use_by' as const, opened: false, memo: null, ...extra,
})
const byItemName = (s: Snapshot, name: string) => s.history.find((i) => i.name === name)!

async function both(scenario: (repo: Repo) => Promise<void>) {
  const out: Record<string, ReturnType<typeof view>> = {}
  for (const { name, repo } of makeRepos()) {
    await scenario(repo)
    out[name] = view(await repo.load())
  }
  return out
}

describe('repo 계약: Supabase 구현 = 체험 모드 구현', () => {
  beforeEach(() => {
    ;(globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage()
  })

  it('냉장고 추가·이름 바꾸기·칸 추가/삭제', async () => {
    const r = await both(async (repo) => {
      await repo.addFridge(tpl, '주방')
      const s = await repo.load()
      await repo.renameFridge(s.fridges[0].id, '주방 냉장고')
      await repo.addCompartment(s.fridges[0].id, '새 칸', 'fridge')
      const c = (await repo.load()).compartments
      await repo.renameCompartment(c[0].id, '이름바꾼 칸')
      await repo.deleteCompartment(c[1].id)
    })
    expect(r.local).toEqual(r.supabase)
    expect(r.local.fridges[0].name).toBe('주방 냉장고')
  })

  it('식품: 넣기·쓰기(수량 감소)·다 먹음·버림·되살림·수정·삭제', async () => {
    const r = await both(async (repo) => {
      await repo.addFridge(tpl, '주방')
      const cid = (await repo.load()).compartments[0].id
      await repo.addItem(input(cid, '우유', 3, { unit: '통', expiry_date: addDays(5) }))
      await repo.addItem(input(cid, '두부', 1))
      await repo.addItem(input(cid, '대파', 1))
      await repo.addItem(input(cid, '계란', 2))
      await repo.addItem(input(cid, '지울것', 1))
      let s = await repo.load()
      await repo.act(byItemName(s, '우유'), 'use') // 3 → 2
      s = await repo.load()
      await repo.act(byItemName(s, '우유'), 'use') // 2 → 1
      s = await repo.load()
      await repo.act(byItemName(s, '두부'), 'use') // 1개면 다 쓴 것(consumed)
      await repo.act(byItemName(s, '대파'), 'discard')
      s = await repo.load()
      await repo.act(byItemName(s, '계란'), 'consume')
      await repo.restoreItem(byItemName(s, '계란').id)
      await repo.updateItem(byItemName(s, '우유').id, { memo: '개봉', opened: true, quantity: 4 })
      await repo.deleteItem(byItemName(s, '지울것').id)
    })
    expect(r.local).toEqual(r.supabase)
    expect(r.local.items.map((i) => i.name)).toEqual(['계란', '우유'].sort((a, b) => a.localeCompare(b)))
    expect(r.local.items.find((i) => i.name === '우유')).toMatchObject({ quantity: 4, opened: true })
    expect(r.local.history.find((i) => i.name === '두부')?.status).toBe('consumed')
    expect(r.local.history.find((i) => i.name === '대파')?.status).toBe('discarded')
  })

  it('식단표: 쓸 재료·양·아이 메뉴, 같은 칸 덮어쓰기, 비우기', async () => {
    const r = await both(async (repo) => {
      await repo.addFridge(tpl, '주방')
      const cid = (await repo.load()).compartments[0].id
      await repo.addItem(input(cid, '두부'))
      await repo.addItem(input(cid, '대파'))
      const s = await repo.load()
      const [tofu, scallion] = [byItemName(s, '두부').id, byItemName(s, '대파').id]
      await repo.setMeal('2026-12-08', 'dinner', ' 된장찌개 ', [tofu, scallion], '죽', { [tofu]: 0.5, [scallion]: 0 })
      await repo.setMeal('2026-12-08', 'dinner', '순두부찌개', [tofu], undefined, { [tofu]: 1 }) // 덮어쓰기
      await repo.setMeal('2026-12-09', 'lunch', '', [], '아이 간식만') // 아이 메뉴만
      await repo.setMeal('2026-12-09', 'dinner', '지울 식단')
      await repo.setMeal('2026-12-09', 'dinner', '   ') // 비우면 지운다
      await repo.setMealSlots(['breakfast', 'dinner'])
    })
    expect(r.local).toEqual(r.supabase)
    expect(r.local.meals).toEqual([
      { date: '2026-12-08', slot: 'dinner', menu: '순두부찌개', kid: null, items: ['두부'], uses: { 두부: 1 } },
      { date: '2026-12-09', slot: 'lunch', menu: '', kid: '아이 간식만', items: [], uses: {} },
    ])
    expect(r.local.mealSlots).toEqual(['breakfast', 'dinner'])
  })

  it('장보기: 담기·체크·해제·삭제·되돌리기', async () => {
    const r = await both(async (repo) => {
      await repo.addShopping(' 우유 ', ' 2통 ')
      await repo.addShopping('대파', undefined, { source: 'recipe', note: '쑥갓두부국 · 대파 부족' })
      await repo.addShopping('계란')
      let s = await repo.load()
      const id = (n: string) => s.shopping.find((x) => x.name === n)!.id
      await repo.checkShopping(id('우유'), true)
      await repo.checkShopping(id('계란'), true)
      await repo.checkShopping(id('계란'), false)
      const gone = s.shopping.filter((x) => x.name === '대파')
      await repo.deleteShopping(gone.map((x) => x.id))
      await repo.deleteShopping([])
      await repo.restoreShopping(gone)
      await repo.restoreShopping([])
      s = await repo.load()
    })
    expect(r.local).toEqual(r.supabase)
    expect(r.local.shopping.find((x) => x.name === '우유')).toMatchObject({ qty: '2통', checked: true, checkedBy: ME, hasCheckedAt: true })
    expect(r.local.shopping.find((x) => x.name === '계란')).toMatchObject({ checked: false, checkedBy: null, hasCheckedAt: false })
    expect(r.local.shopping.find((x) => x.name === '대파')).toMatchObject({ source: 'recipe', note: '쑥갓두부국 · 대파 부족' })
  })

  it('요리 추천 반응: 좋아요 → 싫어요로 덮어쓰기 → 지우기, 이름은 공백 정리', async () => {
    const r = await both(async (repo) => {
      await repo.setRecipeReaction(' 김치볶음 ', 'up')
      await repo.setRecipeReaction('김치볶음', 'down')
      await repo.setRecipeReaction('계란말이', 'up')
      await repo.setRecipeReaction('된장찌개', 'up')
      await repo.setRecipeReaction('된장찌개', null)
    })
    expect(r.local).toEqual(r.supabase)
    expect(r.local.reactions).toEqual([
      { name: '계란말이', reaction: 'up', by: ME },
      { name: '김치볶음', reaction: 'down', by: ME },
    ])
  })

  // 드러난 어긋남(기능 코드는 이 PR 에서 안 고침): 이름이 공백뿐인 반응을 Supabase 는 무시하는데 체험 모드는 이름 없는 반응으로 저장한다
  it.todo('setRecipeReaction("  ", "up"): 체험 모드도 Supabase 처럼 무시해야 한다')

  it('메모: 붙이기·보관함·되돌리기·삭제, 댓글', async () => {
    const r = await both(async (repo) => {
      await repo.addNote({ body: '우유 사오기', color: 'yellow' })
      await repo.addNote({ body: '지난 메모', color: 'pink' })
      await repo.addNote({ body: '떼어낼 메모', color: 'mint' })
      let s = await repo.load()
      const id = (b: string) => [...s.notes, ...s.archivedNotes].find((n) => n.body === b)!.id
      await repo.addComment(id('우유 사오기'), '알겠어요')
      await repo.archiveNote(id('지난 메모'))
      s = await repo.load()
      await repo.unarchiveNote(s.archivedNotes[0].id)
      s = await repo.load()
      await repo.archiveNote(id('지난 메모'))
      s = await repo.load()
      await repo.deleteNote(id('떼어낼 메모'))
    })
    expect(r.local.notes.map((n) => n.body)).toEqual(r.supabase.notes.map((n) => n.body))
    expect(r.local.archivedNotes.map((n) => n.body)).toEqual(['지난 메모'])
    expect(r.local.archivedNotes).toEqual(r.supabase.archivedNotes)
    expect(r.local.comments).toEqual(r.supabase.comments)
  })

  it('빈 집의 첫 load 는 같은 모양', async () => {
    const r = await both(async () => {})
    expect(r.local).toEqual(r.supabase)
  })
})
