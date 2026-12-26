import { Check, ChevronDown, Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { formatCode } from '../lib/code'
import { FRIDGE_TEMPLATES, ZONE_LABEL } from '../lib/templates'
import type { Repo } from '../lib/repo'
import type { Compartment, Fridge, Household, Item, Me, Member, RecipeReaction, Zone } from '../lib/types'
import { useDialog } from './Dialog'
import { BackupSettings } from './BackupSettings'
import { CategoryDaysSettings } from './CategoryDaysSettings'
import { MealSlotSettings } from './MealSlotSettings'
import { RecipeReactionList } from './RecipeReactionList'
import { MemberDevices } from './MemberDevices'
import { RecentlyDone } from './RecentlyDone'
import { ThemeSettings } from './ThemeSettings'
import { PushSettings } from './PushSettings'
import { cx } from '../lib/cx'
import { Button, Card, IconButton, Switch } from './ui'
import { getLargeText, setLargeText } from '../lib/textSize'

interface Props {
  repo: Repo
  household: Household
  fridges: Fridge[]
  compartments: Compartment[]
  me: Me
  members: Member[]
  history: Item[]
  reactions: RecipeReaction[]
  isLocal: boolean
  onSignOut?: () => void
  onChanged: () => void
}

export function Settings({ repo, household, fridges, compartments, me, members, history, reactions, isLocal, onSignOut, onChanged }: Props) {
  const [editing, setEditing] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { ask, confirm, dialog } = useDialog()

  const run = async (fn: () => Promise<void>) => {
    try {
      setError(null)
      await fn()
      onChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : '실패했어요')
    }
  }

  const copyCode = async () => {
    await navigator.clipboard.writeText(household.invite_code)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="mx-auto flex max-w-reading flex-col gap-4">
      <h2 className="text-2xl font-extrabold tracking-tight">설정</h2>
      {error && <p className="rounded-2xl bg-expired-soft p-3 text-sm text-expired">{error}</p>}

      <Card className="p-5">
        <h2 className="text-[15px] font-extrabold">우리 집 식구</h2>
        <ul className="mt-3 flex flex-col gap-1">
          {peopleOf(members, me).map((p) => (
            <li key={p.key} className="flex min-h-11 items-center gap-2">
              <span className={cx('font-bold', !p.name && 'text-faint')}>{p.name ?? '이름 없음'}</span>
              {p.mine && (
                <span className="rounded-md bg-accent-soft px-1.5 py-px text-[11px] font-bold text-accent">나</span>
              )}
              {p.devices > 1 && <span className="text-xs text-muted">기기 {p.devices}대</span>}
              {p.mine && (
                <Button
                  variant="ghost"
                  size="md"
                  className="ml-auto"
                  onClick={async () => {
                    const name = await ask('내 이름', me.name ?? '')
                    if (name) run(() => repo.renameMe(name))
                  }}
                >
                  이름 바꾸기
                </Button>
              )}
            </li>
          ))}
        </ul>
        {!isLocal && (
          <MemberDevices
            members={members}
            me={me}
            confirm={confirm}
            onRemove={(ids) => run(() => repo.removeDevices(ids))}
          />
        )}
      </Card>

      <LargeTextCard />

      <ThemeSettings />

      <RecentlyDone history={history} onRestore={(id) => run(() => repo.restoreItem(id))} />

      {!isLocal && <PushSettings householdId={household.id} />}

      <MealSlotSettings repo={repo} onChanged={onChanged} onError={setError} />

      {!isLocal && (
        <Card className="p-5">
          <h2 className="text-[15px] font-extrabold">우리 집 코드</h2>
          <p className="mt-1 text-sm text-muted">
            다른 폰이나 PC에서 앱을 처음 열 때 이 코드를 넣으면 같은 냉장고를 함께 봐요. 코드가 비밀번호 역할이니
            우리끼리만 공유해 주세요.
          </p>
          <button
            onClick={copyCode}
            className="mt-4 flex w-full items-center justify-center gap-3 rounded-2xl bg-sunken py-4 transition active:brightness-95"
          >
            <span className="tabular font-mono text-xl font-bold tracking-[0.25em]">
              {formatCode(household.invite_code)}
            </span>
            <span
              className={cx('flex items-center gap-1 text-xs font-semibold', copied ? 'text-accent' : 'text-muted')}
            >
              {copied ? <Check size={14} strokeWidth={3} /> : <Copy size={14} />}
              {copied ? '복사함' : '복사'}
            </span>
          </button>
        </Card>
      )}

      <Card className="p-5">
        <h2 className="text-[15px] font-extrabold">보관 공간</h2>
        <ul className="mt-3 flex flex-col gap-2">
          {fridges.map((f) => {
            const comps = compartments.filter((c) => c.fridge_id === f.id)
            const open = editing === f.id
            return (
              <li key={f.id} className="overflow-hidden rounded-2xl border border-line">
                <button
                  className="flex w-full items-center gap-2 p-3.5 text-left"
                  onClick={() => setEditing(open ? null : f.id)}
                  aria-expanded={open}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold">{f.name}</div>
                    <div className="tabular text-xs text-muted">
                      {f.template === 'pantry' ? '실온' : (f.model ?? '모델 미지정')} · 칸 {comps.length}개
                    </div>
                  </div>
                  <span className="flex items-center gap-0.5 text-sm font-semibold text-accent">
                    칸 편집
                    <ChevronDown size={16} className={cx('transition', open && 'rotate-180')} />
                  </span>
                </button>
                {open && (
                  <div className="border-t border-line bg-bg/60 p-3">
                    <ul className="flex flex-col">
                      {comps.map((c) => (
                        <li key={c.id} className="flex items-center gap-2 py-0.5 text-sm">
                          <span className="rounded-md bg-sunken px-1.5 py-px text-[11px] font-semibold text-muted">
                            {ZONE_LABEL[c.zone]}
                          </span>
                          <span className="flex-1 font-medium">{c.name}</span>
                          <IconButton
                            aria-label={`${c.name} 이름 바꾸기`}
                            onClick={async () => {
                              const name = await ask('칸 이름', c.name)
                              if (name) run(() => repo.renameCompartment(c.id, name))
                            }}
                          >
                            <Pencil size={16} />
                          </IconButton>
                          <IconButton
                            aria-label={`${c.name} 삭제`}
                            className="text-expired/80"
                            onClick={async () => {
                              if (await confirm(`'${c.name}' 칸을 지울까요?`, '칸 안에 든 식품 기록도 함께 지워져요.'))
                                run(() => repo.deleteCompartment(c.id))
                            }}
                          >
                            <Trash2 size={16} />
                          </IconButton>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(Object.keys(ZONE_LABEL) as Zone[])
                        // 팬트리에는 실온 칸만, 냉장고에는 실온 칸 빼고
                        .filter((z) => (z === 'pantry') === (f.template === 'pantry'))
                        .map((z) => (
                        <button
                          key={z}
                          className="flex h-9 items-center gap-1 rounded-xl border border-dashed border-faint/60 px-3 text-sm font-semibold text-muted active:bg-sunken"
                          onClick={async () => {
                            const name = await ask(`새 ${ZONE_LABEL[z]} 칸 이름`)
                            if (name) run(() => repo.addCompartment(f.id, name, z))
                          }}
                        >
                          <Plus size={14} strokeWidth={2.6} />
                          {ZONE_LABEL[z]} 칸
                        </button>
                      ))}
                    </div>
                    <div className="mt-3 flex gap-2 border-t border-line pt-3">
                      <Button
                        variant="ghost"
                        size="md"
                        onClick={async () => {
                          const name = await ask('공간 이름', f.name)
                          if (name) run(() => repo.renameFridge(f.id, name))
                        }}
                      >
                        이름 바꾸기
                      </Button>
                      <Button
                        variant="danger"
                        size="md"
                        className="ml-auto"
                        onClick={async () => {
                          if (await confirm(`'${f.name}'을(를) 지울까요?`, '안에 든 모든 식품 기록도 함께 지워져요.'))
                            run(() => repo.deleteFridge(f.id))
                        }}
                      >
                        {f.template === 'pantry' ? '팬트리' : '냉장고'} 삭제
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        <h3 className="mt-5 text-[13px] font-bold text-muted">공간 추가</h3>
        <div className="mt-2 flex flex-col gap-1.5">
          {FRIDGE_TEMPLATES.map((t) => (
            <button
              key={t.id}
              onClick={async () => {
                const name = await ask('공간 이름', t.name)
                if (name) run(() => repo.addFridge(t, name))
              }}
              className="flex min-h-12 items-center gap-2 rounded-2xl border border-dashed border-faint/60 px-3.5 text-left text-sm font-semibold active:bg-sunken"
            >
              <Plus size={16} className="shrink-0 text-accent" strokeWidth={2.6} />
              {t.label}
            </button>
          ))}
        </div>
      </Card>

      <CategoryDaysSettings repo={repo} onError={setError} />

      <Card className="p-5">
        <h2 className="text-[15px] font-extrabold">요리 추천 좋아요·싫어요</h2>
        <p className="mt-1 mb-3 text-sm break-keep text-muted">
          식단표 요리 추천에서 엄지로 표시한 요리예요. 싫어요한 요리는 추천에서 빠지고, 좋아요한 요리는 조금 먼저 보여요. 식구 모두에게 똑같이 보여요.
        </p>
        <RecipeReactionList
          reactions={reactions}
          onUndo={(n) => run(() => repo.setRecipeReaction(n, null))}
        />
      </Card>

      {!isLocal && <BackupSettings householdId={household.id} />}

      {isLocal ? (
        <p className="px-1 text-sm text-muted">
          지금은 체험 모드라 이 기기에만 저장돼요. Supabase를 연결하면 우리 집 코드로 배우자와 함께 쓸 수 있어요.
        </p>
      ) : (
        <Button
          variant="ghost"
          className="bg-surface text-muted shadow-card"
          onClick={async () => {
            if (await confirm('이 기기의 연결을 해제할까요?', '다시 쓰려면 우리 집 코드를 넣어야 해요.', '연결 해제'))
              onSignOut?.()
          }}
        >
          이 기기 연결 해제
        </Button>
      )}
      <Credits />
      {dialog}
    </div>
  )
}

/** 작은 글자를 키우는 스위치. 이 기기에만 적용돼요 */
function LargeTextCard() {
  const [on, setOn] = useState(getLargeText)
  return (
    <Card className="p-5">
      <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-[15px] font-extrabold">글자 크게 보기</span>
          <span className="mt-0.5 block text-sm text-muted">작은 글자를 한 단계 키워요. 이 기기에만 적용돼요.</span>
        </span>
        <Switch
          checked={on}
          aria-label="글자 크게 보기"
          onChange={(v) => {
            setOn(v)
            setLargeText(v)
          }}
        />
      </label>
    </Card>
  )
}

const APP_VERSION = '1.0'

/** 맨 아래 버전. 다섯 번 누르면 만든 사람들 (이스터에그) */
function Credits() {
  const [taps, setTaps] = useState(0)
  const open = taps >= 5
  return (
    <div className="flex flex-col items-center gap-2 pt-2 pb-4">
      <button
        onClick={() => setTaps((n) => (open ? 0 : n + 1))}
        aria-expanded={open}
        className="rounded-lg px-3 py-1 text-xs text-faint tabular active:opacity-60"
      >
        냉장고를 부탁해 v{APP_VERSION}
      </button>
      {open && (
        <Card className="w-full max-w-sm animate-[sheet-up_200ms_ease-out] p-4 text-center">
          <p className="text-sm font-bold">만든 사람들 · 써니사이드업 팀</p>
          <p className="mt-2 text-sm leading-relaxed break-keep text-muted">
            기반 반장 · 3D 공방장 · 디자인 실장
            <br />
            데이터 탐정 · 연동 기사 · 잔기능 요정
            <br />
            그리고 매일 냉장고를 채워 주는 지선 님네 식구들
          </p>
          <p className="mt-3 text-xs font-semibold text-accent">오늘도 맛있는 하루 보내세요</p>
        </Card>
      )}
    </div>
  )
}

/**
 * 식구 목록을 사람 단위로. 한 사람이 폰·PC처럼 기기마다(다시 접속할 때마다) 계정이 달라서 이름으로 묶는다.
 * 이름 없는 계정은 이 기기 것만 보여 준다.
 */
function peopleOf(members: Member[], me: Me) {
  const people = new Map<string, { key: string; name: string | null; mine: boolean; devices: number }>()
  for (const m of members) {
    const mine = m.id === me.id
    if (!m.name && !mine) continue
    const key = m.name ?? m.id
    const p = people.get(key) ?? { key, name: m.name, mine: false, devices: 0 }
    p.devices += 1
    p.mine ||= mine
    people.set(key, p)
  }
  return [...people.values()]
}
