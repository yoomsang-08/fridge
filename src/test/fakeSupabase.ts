import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * 테스트용 가짜 Supabase 클라이언트. repo.ts 가 쓰는 만큼만 흉내 낸다 (메모리 안의 테이블).
 * 실제 DB 의 기본값(id·created_at·status)과 upsert 충돌 키만 채운다. RLS·트리거·마이그레이션은 모른다.
 */
type Row = Record<string, unknown>
type Result = { data: unknown; error: { message: string } | null; count?: number }

const DEFAULTS: Record<string, () => Row> = {
  // 0001_init.sql 의 기본값
  fridges: () => ({ sort_order: 0 }),
  compartments: () => ({ section: 'main', sort_order: 0, layout: null }),
  items: () => ({ status: 'active', barcode: null, purchased_on: null, created_by: 'u1' }),
  meal_plans: () => ({ kid_menu: null, item_ids: [], item_uses: {} }),
  shopping_items: () => ({ qty: null, category: null, source: 'manual', source_note: null, checked: false, checked_by: null, checked_at: null }),
  notes: () => ({ read_at: null, archived_at: null, author_id: 'u1' }),
}

export interface FakeSupabase {
  client: SupabaseClient
  tables: Record<string, Row[]>
}

export function fakeSupabase(opts: { household: string; displayName: string }): FakeSupabase {
  const tables: Record<string, Row[]> = {
    household_members: [{ household_id: opts.household, user_id: 'u1', display_name: opts.displayName, created_at: '2026-01-01T00:00:00Z' }],
    households: [{ id: opts.household, meal_slots: null }],
  }
  let seq = 0
  // 행마다 1ms 씩 늘어나는 시각: 같은 순간에 만든 행도 순서가 정해지게
  const stamp = () => new Date(Date.UTC(2026, 11, 8, 0, 0, 0, ++seq)).toISOString()

  const from = (table: string) => {
    const rows = (tables[table] ??= [])
    type Mode = 'select' | 'insert' | 'update' | 'delete' | 'upsert'
    let mode: Mode = 'select'
    let payload: Row | Row[] = {}
    let conflict: string[] | undefined
    const filters: ((r: Row) => boolean)[] = []
    let orderBy: { col: string; asc: boolean }[] = []
    let max: number | undefined
    let wantRows = false
    let single: 'single' | 'maybe' | null = null

    const run = (): Result => {
      const match = (r: Row) => filters.every((f) => f(r))
      if (mode === 'insert' || mode === 'upsert') {
        const made: Row[] = []
        for (const p of Array.isArray(payload) ? payload : [payload]) {
          const keys = mode === 'upsert' ? (conflict ?? ['id']) : []
          const hit = keys.length ? rows.find((r) => keys.every((k) => r[k] === p[k])) : undefined
          if (hit) {
            Object.assign(hit, p)
            made.push(hit)
          } else {
            const row = { id: crypto.randomUUID(), created_at: stamp(), updated_at: stamp(), ...DEFAULTS[table]?.(), ...p }
            rows.push(row)
            made.push(row)
          }
        }
        return finish(wantRows ? made : null)
      }
      if (mode === 'update') {
        const hit = rows.filter(match)
        for (const r of hit) Object.assign(r, payload)
        return finish(wantRows ? hit : null)
      }
      if (mode === 'delete') {
        const gone = rows.filter(match)
        tables[table] = rows.filter((r) => !gone.includes(r))
        rows.length = 0
        rows.push(...tables[table])
        tables[table] = rows
        return finish(null)
      }
      let out = rows.filter(match)
      for (const o of [...orderBy].reverse()) {
        out = [...out].sort((a, b) => (String(a[o.col] ?? '') < String(b[o.col] ?? '') ? -1 : String(a[o.col] ?? '') > String(b[o.col] ?? '') ? 1 : 0) * (o.asc ? 1 : -1))
      }
      if (max !== undefined) out = out.slice(0, max)
      return finish(out)
    }
    const finish = (data: Row[] | null): Result => {
      if (single) {
        if (data?.length !== 1 && single === 'single') return { data: null, error: { message: 'expected one row' } }
        return { data: data?.[0] ?? null, error: null }
      }
      return { data, error: null }
    }

    const q = {
      select(_cols?: string, o?: { head?: boolean }) {
        if (mode === 'select') {
          if (o?.head) return Object.assign(q, { then: (res: (v: Result) => unknown) => res({ ...run(), data: null, count: rows.filter((r) => filters.every((f) => f(r))).length }) })
        } else wantRows = true
        return q
      },
      insert(p: Row | Row[]) { mode = 'insert'; payload = p; return q },
      upsert(p: Row | Row[], o?: { onConflict?: string }) { mode = 'upsert'; payload = p; conflict = o?.onConflict?.split(','); return q },
      update(p: Row) { mode = 'update'; payload = p; return q },
      delete() { mode = 'delete'; return q },
      eq(col: string, v: unknown) { filters.push((r) => r[col] === v); return q },
      in(col: string, vs: unknown[]) { filters.push((r) => vs.includes(r[col])); return q },
      is(col: string, v: unknown) { filters.push((r) => (r[col] ?? null) === v); return q },
      gte(col: string, v: string) { filters.push((r) => String(r[col]) >= v); return q },
      order(col: string, o?: { ascending?: boolean }) { orderBy.push({ col, asc: o?.ascending !== false }); return q },
      limit(n: number) { max = n; return q },
      single() { single = 'single'; return q },
      maybeSingle() { single = 'maybe'; return q },
      then(res: (v: Result) => unknown, rej?: (e: unknown) => unknown) {
        try { return Promise.resolve(run()).then(res, rej) } catch (e) { return Promise.reject(e) }
      },
    }
    orderBy = []
    return q
  }

  const client = {
    from,
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
    storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }), upload: async () => ({ error: null }), remove: async () => ({}) }) },
    functions: { invoke: async () => ({}) },
    rpc: async () => ({ error: null }),
    channel: () => ({ on() { return this }, subscribe() { return this } }),
    removeChannel: () => {},
  }
  return { client: client as unknown as SupabaseClient, tables }
}
