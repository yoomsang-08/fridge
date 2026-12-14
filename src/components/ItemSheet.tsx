import { ChevronDown, ScanBarcode } from 'lucide-react'
import { PlannedChip } from './PlannedChip'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BarcodeScanner } from './BarcodeScanner'
import { useDialog } from './Dialog'
import { Sheet } from './Sheet'
import { cx } from '../lib/cx'
import { SpaceIcon } from './SpaceIcon'
import { Button, Chip, Field, IconButton, Segmented, TextInput } from './ui'
import { autoDays, categoryOf, guessCategoryByName, CONTAINERS, daysLabel, guessContainer, UNITS, useCategories, tintBg } from '../lib/categories'
import { emojiOfItem } from '../lib/foodLook'
import { addDays, addMonths, daysLeft, expiryLabel, expiryLevel, LEVEL_STYLE, LEVEL_TEXT } from '../lib/expiry'
import {
  foodSearchAvailable,
  guessCategory,
  searchFoodByBarcode,
  searchFoodByName,
  type FoodProduct,
} from '../lib/foodSearch'
import { ZONE_LABEL } from '../lib/templates'
import { isPantry } from '../lib/fridgeShape'
import type { ItemAction } from '../lib/repo'
import type { Compartment, Container, Fridge, Item, ItemInput, Member } from '../lib/types'

/** 기한이 지난 식품 연장: 오늘부터 며칠 더 */
const EXTEND_DAYS: [number, string][] = [
  [1, '1일'],
  [3, '3일'],
  [7, '1주'],
]

const QUICK_VISIBLE = 5
const LAST_SPACE_KEY = 'fridge-last-space'

const QUICK_EXPIRY: { label: string; value: () => string }[] = [
  { label: '오늘', value: () => addDays(0) },
  { label: '+3일', value: () => addDays(3) },
  { label: '+1주', value: () => addDays(7) },
  { label: '+2주', value: () => addDays(14) },
  { label: '+1달', value: () => addMonths(1) },
  // 아래는 '더보기' 를 눌러야 보인다
  { label: '+3달', value: () => addMonths(3) },
  { label: '+6달', value: () => addMonths(6) },
  { label: '+1년', value: () => addMonths(12) },
]

const EASTER_NAMES = new Set(['송지선', '지선'])

/** "제조일로부터 12개월까지" → "12개월" */
function shortShelfLife(text: string | null, days: number): string {
  return text?.replace(/\s+/g, '').match(/\d+(?:\.\d+)?(년|개월|주|일)/)?.[0] ?? `${days}일`
}

interface Props {
  fridges: Fridge[]
  compartments: Compartment[]
  /** 예전에 입력한 식품들: 이름 자동완성과 분류·단위 추천에 사용 */
  history: Item[]
  /** 우리 집 식구: '누가 넣었는지' 표시용 */
  members?: Member[]
  item?: Item
  /** 장보기에서 사 온 것을 넣을 때: 이름·분류·수량이 미리 채워진다 */
  prefill?: { name: string; category?: string | null; quantity?: number; unit?: string }
  /** 장보기에서 연달아 넣는 중이면 몇 번째인지 */
  step?: { index: number; total: number }
  defaultCompartmentId?: string
  onSave: (input: ItemInput, keepOpen: boolean) => Promise<void>
  onAction?: (item: Item, action: ItemAction) => Promise<void>
  onDelete?: (item: Item) => Promise<void>
  onClose: () => void
}

export function ItemSheet({
  fridges,
  compartments,
  history,
  members = [],
  item,
  prefill,
  step,
  defaultCompartmentId,
  onSave,
  onAction,
  onDelete,
  onClose,
}: Props) {
  // 새로 넣을 때 기본 칸: 칸별 보기에서 고른 칸 > 마지막으로 넣은 공간의 첫 칸 > 첫 냉장고의 첫 칸
  const lastSpace = localStorage.getItem(LAST_SPACE_KEY)
  const initialCompartment =
    item?.compartment_id ??
    defaultCompartmentId ??
    compartments.find((c) => c.fridge_id === lastSpace)?.id ??
    compartments[0]?.id ??
    ''
  const [compartmentId, setCompartmentId] = useState(initialCompartment)
  const [spaceId, setSpaceId] = useState(
    compartments.find((c) => c.id === initialCompartment)?.fridge_id ?? fridges[0]?.id ?? '',
  )
  const [name, setName] = useState(item?.name ?? prefill?.name ?? '')
  const [category, setCategory] = useState(item?.category ?? prefill?.category ?? 'etc')
  // 칩을 직접 누르기 전까지는 이름을 보고 분류를 정한다 (같은 이름을 넣은 적 있으면 그때 분류)
  const [categoryTouched, setCategoryTouched] = useState(!!item)
  // 자동으로 고른 칩이 가로 스크롤 밖에 있으면 보이게
  useEffect(() => {
    if (!categoryTouched && !name.trim() && !prefill?.category) return
    document.querySelector(`[data-cat="${category}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [category, categoryTouched, name, prefill?.category])
  const [quantity, setQuantity] = useState(item?.quantity ?? prefill?.quantity ?? 1)
  const [unit, setUnit] = useState(item?.unit ?? prefill?.unit ?? '개')
  const [container, setContainer] = useState<Container | null>(item?.container ?? null)
  const containerGuess = useMemo(() => guessContainer(name, unit), [name, unit])
  const categories = useCategories().filter((c) => !c.hidden || c.id === item?.category)
  const [expiry, setExpiry] = useState<string | null>(item?.expiry_date ?? null)
  // 직접 날짜를 고르기 전까지는 '넣은 날 + 분류별 자동 기한'을 쓴다. 고치는 식품은 처음부터 직접 고른 것으로
  const [expiryTouched, setExpiryTouched] = useState(!!item)
  const [putDate, setPutDate] = useState(() => addDays(0))
  const [expiryType, setExpiryType] = useState(item?.expiry_type ?? 'use_by')
  const [opened, setOpened] = useState(item?.opened ?? false)
  const [memo, setMemo] = useState(item?.memo ?? '')
  const [moreExpiry, setMoreExpiry] = useState(false)
  // 칸 고르기는 접어 두고 지금 칸만 한 줄로 보여 준다. '바꾸기'를 눌러야 칸 버튼이 펼쳐진다
  const [placeOpen, setPlaceOpen] = useState(!initialCompartment)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 식품안전나라 검색: 마지막으로 검색한 이름과 결과를 함께 들고 있어서 입력이 바뀌면 자연히 숨겨진다
  const [found, setFound] = useState<{ q: string; items: FoodProduct[]; failed?: boolean } | null>(null)
  const [searching, setSearching] = useState(false)
  const [picked, setPicked] = useState<FoodProduct | null>(null)
  const [scanning, setScanning] = useState(false)
  const [scanNote, setScanNote] = useState<string | null>(null)
  const [nameFocused, setNameFocused] = useState(!item && !prefill)
  // 이스터에그 한 줄. 3초 뒤 저절로 사라진다 (docs/design.md 이스터에그 절)
  const [egg, setEgg] = useState<string | null>(null)
  const eggTimer = useRef(0)
  const eggShown = useRef(new Set<string>())
  // 같은 문구는 시트를 열 때마다 한 번만
  const showEgg = (text: string) => {
    if (eggShown.current.has(text)) return
    eggShown.current.add(text)
    setEgg(text)
    window.clearTimeout(eggTimer.current)
    eggTimer.current = window.setTimeout(() => setEgg(null), 3000)
  }
  useEffect(() => () => window.clearTimeout(eggTimer.current), [])
  const canSearch = foodSearchAvailable && !item

  const { confirm, dialog } = useDialog()

  const suggestions = useMemo(() => {
    const q = name.trim()
    if (!q || item) return []
    const seen = new Map<string, Item>()
    for (const h of history) if (h.name.includes(q) && h.name !== q && !seen.has(h.name)) seen.set(h.name, h)
    return [...seen.values()].slice(0, 6)
  }, [name, history, item])

  useEffect(() => {
    const q = name.trim()
    if (!canSearch || q.length < 2 || q === picked?.name) return
    let cancelled = false
    const timer = window.setTimeout(async () => {
      setSearching(true)
      try {
        const items = await searchFoodByName(q)
        if (!cancelled) setFound({ q, items })
      } catch {
        if (!cancelled) setFound({ q, items: [], failed: true })
      } finally {
        if (!cancelled) setSearching(false)
      }
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [name, canSearch, picked])

  // 바코드로 찾은 후보는 q 가 '' 로 들어온다
  const fresh = !!found && found.q !== '' && found.q === name.trim() && name.trim() !== picked?.name
  const products = !found
    ? []
    : found.q === ''
      ? found.items.length > 1
        ? found.items.slice(0, 5)
        : []
      : fresh && nameFocused
        ? found.items.slice(0, 5)
        : []
  // 후보 자리에 한 줄로 보여주는 검색 상태
  const searchStatus = searching
    ? '찾는 중…'
    : fresh && found!.failed
      ? '검색이 잠시 안 돼요. 직접 입력해 주세요.'
      : fresh && found!.items.length === 0
        ? '못 찾았어요. 이 이름 그대로 저장돼요.'
        : null
  const shelfDays = picked && name === picked.name ? picked.shelfLifeDays : null
  const shelfDate = shelfDays ? addDays(shelfDays) : null
  // 유통기한이 안 찍힌 재료: 넣은 날 + 분류·칸 종류별 일수 (설정 > 자동 기한). 제품 소비기한이 있으면 그쪽 칩이 먼저
  const zone = compartments.find((c) => c.id === compartmentId)?.zone
  const auto = !item && !shelfDate && zone ? autoDays(category, zone) : null
  const autoDate = auto ? addDays(auto, new Date(`${putDate}T00:00:00`)) : null
  const expiryValue = expiryTouched ? expiry : (autoDate ?? expiry)
  const pickExpiry = (v: string | null) => {
    setExpiry(v)
    setExpiryTouched(true)
  }

  const pickProduct = (p: FoodProduct) => {
    setName(p.name)
    setCategory(guessCategory(p))
    setPicked(p)
    setScanNote(null)
    // 팀 이름이 써니사이드업이라 달걀은 그냥 못 지나친다
    if (guessCategory(p) === 'egg') showEgg('써니사이드업 재료 확보!')
  }

  const lookupBarcode = async (barcode: string) => {
    setScanning(false)
    setScanNote(`${barcode} 찾는 중…`)
    try {
      const items = await searchFoodByBarcode(barcode)
      if (items.length === 0) {
        setScanNote(`바코드 ${barcode}로는 못 찾았어요. 이름으로 검색해 주세요.`)
        document.getElementById('item-name')?.focus()
        return
      }
      pickProduct(items[0])
      // 이름이 다른 후보가 더 있으면 고를 수 있게 보여준다
      if (items.length > 1) setFound({ q: '', items })
    } catch {
      setScanNote('검색 서버에 연결하지 못했어요. 이름을 직접 입력해 주세요.')
    }
  }

  const pickSuggestion = (h: Item) => {
    setName(h.name)
    setPicked(null)
    setCategory(h.category)
    setUnit(h.unit)
    setExpiryType(h.expiry_type)
  }

  // 식품안전나라에서 고른 이름 그대로면 원본 정보도 남긴다 (나중에 일괄 재분류 근거)
  const fromProduct = picked && name.trim() === picked.name ? picked : null
  /** 새 칸은 값이 있을 때만 보낸다: 0007 마이그레이션 전에도 기본 저장은 되도록 */
  const productFields = (): Partial<ItemInput> => {
    const f: Partial<ItemInput> = {}
    if (container || item?.container) f.container = container
    if (fromProduct?.foodType) f.food_type = fromProduct.foodType
    if (fromProduct?.barcode) f.barcode = fromProduct.barcode
    return f
  }

  const reset = () => {
    setName('')
    setQuantity(1)
    setExpiry(null)
    setExpiryTouched(false)
    setCategoryTouched(false)
    setCategory('etc')
    setOpened(false)
    setContainer(null)
    setMemo('')
    setPicked(null)
    setFound(null)
    setScanNote(null)
  }

  /** expiryOverride: 기한 연장처럼 날짜만 바꿔 바로 저장할 때 */
  const save = async (keepOpen: boolean, expiryOverride?: string) => {
    if (!name.trim() || !compartmentId) return
    setBusy(true)
    setError(null)
    try {
      if (!item && spaceId) localStorage.setItem(LAST_SPACE_KEY, spaceId)
      await onSave(
        {
          compartment_id: compartmentId,
          name: name.trim(),
          category,
          quantity,
          unit,
          expiry_date: expiryOverride ?? expiryValue,
          expiry_type: expiryType,
          opened,
          memo: memo.trim() || null,
          ...productFields(),
        },
        keepOpen,
      )
      if (keepOpen) reset()
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했어요')
    } finally {
      setBusy(false)
    }
  }

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  const canSave = !busy && !!name.trim() && !!compartmentId
  const lv = expiryLevel(expiryValue)
  const placeLabel = (id: string) => {
    const c = compartments.find((x) => x.id === id)
    const f = fridges.find((x) => x.id === c?.fridge_id)
    if (!c) return ''
    if (isPantry(f)) return f!.name
    return fridges.length > 1 && f ? `${f.name} · ${c.name}` : c.name
  }
  const placeSpace = fridges.find((f) => f.id === compartments.find((c) => c.id === compartmentId)?.fridge_id)

  return (
    <>
      <Sheet
        title={item ? '식품 정보' : step ? `식품 넣기 (${step.index + 1}/${step.total})` : '식품 넣기'}
        onClose={onClose}
        footer={
          <>
            {!item && !step && (
              <Button variant="secondary" className="flex-1" disabled={!canSave} onClick={() => save(true)}>
                저장하고 계속
              </Button>
            )}
            <Button className="flex-[1.2]" disabled={!canSave} onClick={() => save(false)}>
              {step && step.index + 1 < step.total ? '저장하고 다음' : '저장'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-6">
          {item && onAction && (
            <ItemSummary
              item={item}
              place={placeLabel(item.compartment_id)}
              busy={busy}
              onAct={(a) => run(() => onAction(item, a))}
              onExtend={(days) => {
                const v = addDays(days)
                pickExpiry(v)
                save(false, v)
              }}
            />
          )}

          {item && <h3 className="-mb-2 border-t border-line pt-5 text-xs font-bold text-faint">정보 고치기</h3>}

          <Field label="무엇인가요?">
            <div className="relative flex gap-2">
              {/* 아래 칩이 밀리지 않도록 입력창 아래에 겹쳐 띄운다. 누름은 통과 */}
              {egg && (
                <p className="pointer-events-none absolute top-full left-0 z-10 mt-1.5 rounded-xl bg-accent-soft px-3 py-1.5 text-sm font-semibold text-accent shadow-card">
                  {egg}
                </p>
              )}
              <TextInput
                id="item-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  if (!categoryTouched) setCategory(guessCategoryByName(e.target.value, history) ?? 'etc')
                  if (EASTER_NAMES.has(e.target.value.trim()))
                    showEgg('이 냉장고의 주인공이시네요. 오늘도 맛있는 하루 보내세요.')
                }}
                onFocus={() => setNameFocused(true)}
                onBlur={() => setNameFocused(false)}
                placeholder="예: 서울우유 1L, 김치, 삼겹살"
                className="min-w-0 flex-1 font-semibold"
                autoFocus={!item}
                enterKeyHint="done"
              />
              {canSearch && (
                <IconButton
                  className="h-12 w-12 rounded-2xl border border-line bg-surface text-ink"
                  onClick={() => setScanning(true)}
                  aria-label="바코드 찍기"
                >
                  <ScanBarcode size={22} strokeWidth={2.2} />
                </IconButton>
              )}
            </div>
            {scanNote && <p className="mt-2 text-sm text-muted">{scanNote}</p>}
            {picked && name === picked.name && (picked.maker || picked.foodType) && (
              <p className="mt-2 text-[13px] text-muted">
                {[picked.maker, picked.foodType].filter(Boolean).join(' · ')}
              </p>
            )}
            {products.length > 0 && (
              <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
                {products.map((p, i) => (
                  <li key={`${p.reportNo ?? p.barcode}-${i}`}>
                    <button
                      // 입력창 blur 로 목록이 닫히기 전에 고를 수 있게
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        pickProduct(p)
                        setFound(null)
                      }}
                      className="w-full px-4 py-2.5 text-left transition active:bg-sunken"
                    >
                      <div className="text-sm font-semibold">{p.name}</div>
                      <div className="mt-0.5 text-xs text-muted">
                        {[p.maker, p.foodType, p.shelfLifeText].filter(Boolean).join(' · ')}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {searchStatus && products.length === 0 && nameFocused && (
              <p className="mt-2 text-xs text-muted">{searchStatus}</p>
            )}
            {suggestions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {suggestions.map((s) => (
                  <Chip key={s.id} tone="suggest" onClick={() => pickSuggestion(s)}>
                    {s.name}
                  </Chip>
                ))}
              </div>
            )}
            <div className="-mx-5 mt-3 flex gap-1.5 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
              {categories.map((c) => (
                <Chip
                  key={c.id}
                  data-cat={c.id}
                  active={c.id === category && (categoryTouched || !!item || !!name.trim() || !!prefill?.category)}
                  onClick={() => {
                    setCategory(c.id)
                    setCategoryTouched(true)
                  }}
                >
                  <span aria-hidden>{c.emoji}</span> {c.label}
                  {!categoryTouched && c.id === category && category !== 'etc' && (
                    <span className="rounded-md bg-on-ink/20 px-1 text-[10px] font-bold">자동</span>
                  )}
                </Chip>
              ))}
            </div>
            {!item && !categoryTouched && !name.trim() && !prefill?.category && (
              <p className="mt-2 text-xs text-muted">이름을 쓰면 분류가 자동으로 골라져요</p>
            )}
          </Field>

          <Field
            label="어디에 넣나요?"
            aside={
              placeOpen &&
              compartmentId && (
                <button className="h-8 text-sm font-semibold text-accent" onClick={() => setPlaceOpen(false)}>
                  접기
                </button>
              )
            }
          >
            {!placeOpen ? (
              <button
                onClick={() => setPlaceOpen(true)}
                aria-expanded={false}
                className="flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-line px-3.5 text-left transition active:bg-sunken"
              >
                {placeSpace && <SpaceIcon fridge={placeSpace} />}
                <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{placeLabel(compartmentId)}</span>
                <span className="shrink-0 text-sm font-semibold text-accent">바꾸기</span>
              </button>
            ) : (
              <>
                {fridges.length > 1 && (
                  <div className="-mx-5 mb-2.5 flex gap-1.5 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
                    {fridges.map((f) => (
                      <Chip
                        key={f.id}
                        active={spaceId === f.id}
                        onClick={() => {
                          setSpaceId(f.id)
                          setCompartmentId(compartments.find((c) => c.fridge_id === f.id)?.id ?? '')
                          if (isPantry(f)) setPlaceOpen(false)
                        }}
                      >
                        <SpaceIcon fridge={f} />
                        {f.name}
                      </Chip>
                    ))}
                  </div>
                )}
                {isPantry(fridges.find((f) => f.id === spaceId)) ? (
                  <p className="rounded-xl bg-sunken px-3.5 py-3 text-sm text-muted">
                    팬트리는 칸을 고르지 않아요. 넣은 순서대로 보여 드려요.
                  </p>
                ) : (
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {compartments
                    .filter((c) => c.fridge_id === spaceId)
                    .map((c) => {
                      const on = c.id === compartmentId
                      return (
                        <button
                          key={c.id}
                          onClick={() => {
                            setCompartmentId(c.id)
                            setPlaceOpen(false)
                          }}
                          aria-pressed={on}
                          className={cx(
                            'flex min-h-12 flex-col justify-center rounded-xl border px-3 py-1.5 text-left text-sm font-semibold transition',
                            on
                              ? 'border-accent bg-accent-soft text-accent ring-1 ring-accent'
                              : 'border-line active:bg-sunken',
                          )}
                        >
                          <span className={cx('text-[10px] font-semibold', on ? 'text-accent' : 'text-muted')}>
                            {ZONE_LABEL[c.zone]}
                          </span>
                          <span className="truncate">{c.name}</span>
                        </button>
                      )
                    })}
                </div>
                )}
              </>
            )}
          </Field>

          <Field label="얼마나?">
            <div className="flex items-center gap-1.5">
              <button
                className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-sunken text-2xl font-medium active:brightness-95"
                onClick={() => setQuantity((q) => Math.max(0, +(q - 1).toFixed(2)))}
                aria-label="하나 빼기"
              >
                −
              </button>
              <input
                id="item-quantity"
                type="number"
                inputMode="decimal"
                min={0}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="tabular h-12 w-16 rounded-xl bg-transparent text-center text-xl font-extrabold outline-none focus:bg-sunken"
              />
              <button
                className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-sunken text-2xl font-medium active:brightness-95"
                onClick={() => setQuantity((q) => +(q + 1).toFixed(2))}
                aria-label="하나 더하기"
              >
                +
              </button>
              <label className="relative ml-1">
                <select
                  id="item-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="h-12 appearance-none rounded-xl border border-line bg-surface pr-8 pl-3 text-base font-semibold"
                >
                  {UNITS.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
                <ChevronDown
                  size={16}
                  className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted"
                />
              </label>
              <Chip
                active={opened}
                className="ml-auto h-12 rounded-xl"
                onClick={() => setOpened(!opened)}
                aria-pressed={opened}
              >
                개봉함
              </Chip>
            </div>
            <p className="mt-3 text-xs font-semibold text-muted">용기 · 안 골라도 돼요</p>
            <div className="-mx-5 mt-1.5 flex gap-1.5 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
              {CONTAINERS.map((c) => (
                <Chip
                  key={c.id}
                  // 앱이 짐작한 용기는 고른 것과 구분되게 추천 칩으로
                  tone={!container && c.id === containerGuess ? 'suggest' : 'default'}
                  active={c.id === container}
                  aria-pressed={c.id === container}
                  className="h-8 text-[13px]"
                  onClick={() => setContainer(c.id === container ? null : c.id)}
                >
                  {c.label}
                </Chip>
              ))}
            </div>
          </Field>

          <Field
            label="언제까지?"
            aside={
              <Segmented
                value={expiryType}
                onChange={setExpiryType}
                options={[
                  ['use_by', '소비기한'],
                  ['sell_by', '유통기한'],
                ]}
              />
            }
          >
            <label className="flex h-14 items-center gap-3 rounded-2xl bg-sunken/70 pr-3 pl-4 focus-within:ring-4 focus-within:ring-accent-soft">
              <input
                id="item-expiry"
                type="date"
                value={expiryValue ?? ''}
                onChange={(e) => pickExpiry(e.target.value || null)}
                className="tabular min-w-0 flex-1 bg-transparent text-base font-bold outline-none"
              />
              {autoDate && !expiryTouched && (
                <span className="shrink-0 rounded-md bg-accent-soft px-1.5 text-[11px] font-bold text-accent">자동</span>
              )}
              <span className={cx('tabular shrink-0 rounded-lg px-2 py-1 text-[13px] font-extrabold', LEVEL_STYLE[lv])}>
                {expiryLabel(expiryValue)}
              </span>
            </label>
            {shelfDate && expiryValue !== shelfDate && (
              <div className="mt-2">
                <Chip tone="suggest" onClick={() => pickExpiry(shelfDate)}>
                  제품 기준 {shortShelfLife(picked!.shelfLifeText, shelfDays!)} · 날짜 넣기
                </Chip>
                <p className="mt-1 text-xs text-faint">
                  {picked!.shelfLifeText}. 제조일 기준이라 실제보다 길 수 있어요. 포장에 찍힌 날짜가 정확해요.
                </p>
              </div>
            )}
            {autoDate && !expiryTouched && (
              <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted">
                <label className="flex items-center gap-1">
                  넣은 날
                  <input
                    type="date"
                    aria-label="넣은 날"
                    value={putDate}
                    max={addDays(0)}
                    onChange={(e) => e.target.value && setPutDate(e.target.value)}
                    className="tabular rounded-lg bg-sunken px-1.5 py-0.5 font-bold text-ink"
                  />
                </label>
                <span>
                  + {daysLabel(auto)} ({ZONE_LABEL[zone!]} {categoryOf(category).label} 기준)
                </span>
              </div>
            )}
            {autoDate && expiryTouched && expiryValue !== autoDate && (
              <div className="mt-2">
                <Chip tone="suggest" onClick={() => setExpiryTouched(false)}>
                  자동 기한 {daysLabel(auto)} · 다시 쓰기
                </Chip>
              </div>
            )}
            {!item && !shelfDate && zone === 'pantry' && !auto && (
              <p className="mt-2 text-xs text-muted">이 분류는 실온에 두면 금방 상해요. 냉장고 칸을 추천해요.</p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(moreExpiry ? QUICK_EXPIRY : QUICK_EXPIRY.slice(0, QUICK_VISIBLE)).map((q) => {
                const v = q.value()
                return (
                  <Chip key={q.label} active={expiryValue === v} onClick={() => pickExpiry(v)}>
                    {q.label}
                  </Chip>
                )
              })}
              {!moreExpiry && (
                <Chip className="text-muted" onClick={() => setMoreExpiry(true)}>
                  더보기
                </Chip>
              )}
              <Chip active={expiryValue === null} onClick={() => pickExpiry(null)}>
                기한 없음
              </Chip>
            </div>
          </Field>

          <Field label="메모">
            <TextInput id="item-memo" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="선택 사항" />
          </Field>

          {error && <p className="rounded-xl bg-expired-soft p-3 text-sm text-expired">{error}</p>}

          {item && <AddedBy item={item} members={members} />}

          {item && onDelete && (
            <button
              className="-mt-2 self-center py-1 text-[13px] font-semibold text-expired/80"
              disabled={busy}
              onClick={async () => {
                if (await confirm('기록에서 지울까요?', `'${item.name}'을(를) 먹은 기록 없이 완전히 지워요.`))
                  run(() => onDelete(item))
              }}
            >
              기록에서 지우기
            </button>
          )}
        </div>
      </Sheet>
      {dialog}
      {scanning && <BarcodeScanner onDetected={lookupBarcode} onClose={() => setScanning(false)} />}
    </>
  )
}

/** "민상 님이 10월 31일에 넣었어요" */
function AddedBy({ item, members }: { item: Item; members: Member[] }) {
  const who = members.find((m) => m.id === item.created_by)?.name
  const d = new Date(item.created_at)
  const when = `${d.getMonth() + 1}월 ${d.getDate()}일`
  return (
    <p className="tabular -mb-2 text-xs text-muted">{who ? `${who} 님이 ${when}에 넣었어요` : `${when}에 넣었어요`}</p>
  )
}

/** 식품을 눌렀을 때 맨 위: 지금 상태 한눈에 + 바로 하는 일. 고치는 양식은 그 아래 */
function ItemSummary({
  item,
  place,
  busy,
  onAct,
  onExtend,
}: {
  item: Item
  place: string
  busy: boolean
  onAct: (action: ItemAction) => void
  onExtend: (days: number) => void
}) {
  const cat = categoryOf(item.category)
  const lv = expiryLevel(item.expiry_date)
  const many = item.quantity > 1
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center gap-3 rounded-2xl bg-bg p-3.5">
        <span
          className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-2xl"
          style={{ backgroundColor: tintBg(cat.tint) }}
          aria-hidden
        >
          {emojiOfItem(item, cat.emoji)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-extrabold">{item.name}</p>
          <p className="tabular truncate text-xs text-muted">
            {item.quantity}
            {item.unit}
            {item.opened && ' · 개봉'} · {place}
          </p>
        </div>
        <div className="tabular shrink-0 text-right">
          <p className={cx('text-sm font-extrabold', LEVEL_TEXT[lv], lv === 'ok' && 'font-semibold')}>
            {expiryLabel(item.expiry_date)}
          </p>
          {item.expiry_date && (
            <p className="text-[11px] text-muted">
              {item.expiry_type === 'use_by' ? '소비' : '유통'} {item.expiry_date.slice(5).replace('-', '/')}
            </p>
          )}
        </div>
      </div>
      <div className="flex px-1 empty:hidden">
        <PlannedChip itemId={item.id} unit={item.unit} />
      </div>
      {lv === 'expired' && (
        <div className="rounded-2xl bg-expired-soft p-3.5">
          <p className="text-sm font-extrabold text-expired">
            {item.expiry_type === 'use_by' ? '소비기한' : '유통기한'}이 {-daysLeft(item.expiry_date)!}일 지났어요
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink/80">
            {item.expiry_type === 'use_by'
              ? '소비기한이 지나면 먹지 않는 게 안전해요. 냉동해 두었거나 냄새·색·포장이 괜찮아서 더 둘 거라면 기한을 늘려 주세요.'
              : '유통기한은 파는 기한이라, 보관을 잘했다면 며칠 더 먹을 수 있어요. 냄새·색·포장을 확인하고 늘려 주세요.'}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="mr-0.5 text-xs font-semibold text-muted">오늘부터</span>
            {EXTEND_DAYS.map(([d, l]) => (
              <Chip key={d} disabled={busy} onClick={() => onExtend(d)}>
                {l} 더
              </Chip>
            ))}
          </div>
        </div>
      )}
      <div className={cx('grid gap-2', many ? 'grid-cols-3' : 'grid-cols-2')}>
        {many && (
          <Button variant="secondary" size="md" disabled={busy} onClick={() => onAct('use')}>
            1{item.unit} 썼어요
          </Button>
        )}
        <Button variant="secondary" size="md" disabled={busy} onClick={() => onAct('consume')}>
          다 먹었어요
        </Button>
        <Button variant="ghost" size="md" disabled={busy} onClick={() => onAct('discard')}>
          버렸어요
        </Button>
      </div>
    </section>
  )
}
