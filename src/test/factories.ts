import type { Item, MealPlan, ShoppingItem } from '../lib/types'

/** 테스트용 기준일: 2026-12-08(화). 그 주 월요일은 12-07 */
export const BASE = new Date(2026, 11, 8)

export function item(p: Partial<Item> & { name: string }): Item {
  return {
    id: p.id ?? `i-${p.name}`,
    household_id: 'h',
    compartment_id: 'c',
    category: 'etc',
    quantity: 1,
    unit: '개',
    expiry_date: null,
    expiry_type: 'use_by',
    purchased_on: null,
    opened: false,
    memo: null,
    barcode: null,
    status: 'active',
    created_by: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...p,
  }
}

export function meal(p: Partial<MealPlan> & { plan_date: string; slot: MealPlan['slot'] }): MealPlan {
  return {
    id: `m-${p.plan_date}-${p.slot}`,
    household_id: 'h',
    menu: '',
    author_name: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...p,
  }
}

export function shop(p: Partial<ShoppingItem> & { name: string }): ShoppingItem {
  return {
    id: `s-${p.name}`,
    household_id: 'h',
    qty: null,
    category: null,
    source: 'manual',
    source_note: null,
    checked: false,
    checked_by: null,
    checked_at: null,
    added_by: null,
    created_at: '2026-12-01T00:00:00Z',
    ...p,
  }
}
