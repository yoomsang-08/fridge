import { ChevronRight, DoorClosed, DoorOpen, ExternalLink, Minus, Plus, RefreshCw, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { cx } from '../lib/cx'
import {
  errorText,
  FLEX_MODE_LABEL,
  type DeviceStatus,
  type FridgeCommand,
  type FridgeState,
  type SmartThings,
  type Zone,
  takeOAuthResult,
} from '../lib/smartthings'
import { useDialog } from './Dialog'
import { Sheet } from './Sheet'
import { Button, Card, Field, IconButton, Switch, TextInput } from './ui'

const ZONE_NAME: Record<Zone, string> = { cooler: '냉장실', freezer: '냉동실' }
const REFRESH_MS = 60_000
/** 명령을 보낸 뒤 냉장고가 바뀐 값을 알려줄 때까지 잠깐 기다린다 */
const SETTLE_MS = 2_000

/** 문이 이만큼 넘게 열려 있으면 경고로 보여준다 */
const DOOR_WARN_MS = 60_000

/**
 * 스마트싱스로 연결한 실제 냉장고의 온도·문·급속 기능.
 * 냉장고 탭 맨 위에 한 장짜리 요약으로 보이고, 누르면 시트로 올라와 온도를 바꾸거나 급속냉동을 켠다.
 * 냉장고 그림을 밀어내지 않도록 자세한 내용은 제자리에서 펼치지 않는다
 */
export function FridgeStatus({ st }: { st: SmartThings }) {
  // 삼성 계정 로그인에서 돌아왔으면 결과를 펼친 상태로 보여준다
  const [notice, setNotice] = useState(takeOAuthResult)
  const [open, setOpen] = useState(notice !== null)
  const [status, setStatus] = useState<DeviceStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadedAt, setLoadedAt] = useState<number>(0)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setStatus(await st.status())
      setLoadedAt(Date.now())
      setError(null)
    } catch (e) {
      setError(errorText(e))
    }
  }, [st])

  useEffect(() => {
    load()
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS)
    const onFocus = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [load])

  const send = async (command: FridgeCommand, optimistic: (s: FridgeState) => void) => {
    if (!status?.connected) return
    const next = structuredClone(status)
    optimistic(next.state)
    setStatus(next)
    setBusy(true)
    try {
      await st.send(command)
      setError(null)
      await new Promise((r) => setTimeout(r, SETTLE_MS))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
      load()
    }
  }

  if (!status && !error) {
    return <Card className="p-5 text-sm text-muted">냉장고 상태 불러오는 중…</Card>
  }

  if (!status?.connected) {
    return (
      <>
        <Card className="flex items-center gap-3 p-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-extrabold">냉장고 상태</h2>
            <p className="text-xs break-keep text-muted">
              {error ?? '스마트싱스를 연결하면 온도와 문 상태가 여기 보여요'}
            </p>
          </div>
          <Button variant="secondary" size="md" onClick={() => setOpen(true)}>
            연결
          </Button>
        </Card>
        {open && (
          <Sheet title="스마트싱스 냉장고 연결" onClose={() => setOpen(false)}>
            <div className="flex flex-col gap-4">
              {notice && <Notice {...notice} st={st} onClose={() => setNotice(null)} />}
              {error && !notice && <ErrorNote text={error} />}
              <ConnectCard st={st} oauth={status?.oauth !== false} onConnected={load} onCancel={() => setOpen(false)} />
            </div>
          </Sheet>
        )}
      </>
    )
  }

  const s = status.state
  const summary = <SummaryCard state={s} now={loadedAt} onOpen={() => setOpen(true)} />
  if (!open) return summary

  return (
    <>
      {summary}
      <Sheet title="냉장고 상태" onClose={() => setOpen(false)}>
        <div className="flex flex-col gap-6">
          {notice && <Notice {...notice} st={st} onClose={() => setNotice(null)} />}
          {error && <ErrorNote text={error} />}

          {/* 사람들이 가장 자주 보는 순서: 온도 → 문 → 급속 → 전기·변온 → 연결 */}
          <section>
            <div className="mb-2 flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <h3 className="text-[15px] font-extrabold">{s.label} 온도</h3>
                <p className="text-xs text-muted">{busy ? '냉장고에 보내는 중…' : `${ago(loadedAt)} 확인`}</p>
              </div>
              <IconButton aria-label="새로고침" onClick={load} disabled={busy}>
                <RefreshCw size={18} className={cx(busy && 'animate-spin motion-reduce:animate-none')} />
              </IconButton>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {(['cooler', 'freezer'] as const).map((z) => (
                <ZoneTile
                  key={z}
                  zone={z}
                  state={s}
                  disabled={busy}
                  onApply={(value) =>
                    send({ kind: 'setpoint', zone: z, value }, (n) => {
                      n[z].setpoint = value
                    })
                  }
                />
              ))}
            </div>
          </section>

          <DoorRow state={s} now={loadedAt} />

          <section>
            <h3 className="mb-2 text-[15px] font-extrabold">빠르게 차갑게</h3>
            <div className="flex flex-col gap-2">
              <SwitchRow
                title="급속냉동"
                hint="장 본 고기·생선을 빨리 얼려요"
                on={s.powerFreeze}
                disabled={busy}
                onToggle={(on) =>
                  send({ kind: 'powerFreeze', on }, (n) => {
                    n.powerFreeze = on
                  })
                }
              />
              <SwitchRow
                title="급속냉장"
                hint="음료나 반찬을 빨리 식혀요"
                on={s.powerCool}
                disabled={busy}
                onToggle={(on) =>
                  send({ kind: 'powerCool', on }, (n) => {
                    n.powerCool = on
                  })
                }
              />
            </div>
          </section>

          <div className="grid grid-cols-2 divide-x divide-line rounded-2xl bg-bg p-4">
            <div className="pr-4">
              <p className="text-[13px] font-bold text-muted">이번 달 전기</p>
              <p className="tabular mt-1 text-lg font-extrabold">{s.monthKwh ?? '-'} kWh</p>
              {s.powerW !== null && <p className="tabular text-xs text-muted">지금 {s.powerW}W</p>}
            </div>
            <div className="pl-4">
              <p className="text-[13px] font-bold text-muted">변온실</p>
              <p className="mt-1 text-lg font-extrabold">{(s.flexMode && FLEX_MODE_LABEL[s.flexMode]) ?? '-'}</p>
              <p className="text-xs text-muted">스마트싱스 앱에서 바꿔요</p>
            </div>
          </div>

          {st.demo ? (
            <p className="text-center text-xs break-keep text-faint">
              체험 모드라 예시 값이에요. Supabase를 연결하고 스마트싱스 토큰을 넣으면 우리 집 냉장고가 보여요.
            </p>
          ) : (
            <LinkCard
              st={st}
              oauthLinked={status.auth === 'oauth'}
              oauthAvailable={!!status.oauth}
              linkedAt={status.linkedAt}
              now={loadedAt}
              onChanged={load}
            />
          )}
        </div>
      </Sheet>
    </>
  )
}

function ZoneTile({
  zone,
  state,
  disabled,
  onApply,
}: {
  zone: Zone
  state: FridgeState
  disabled: boolean
  onApply: (value: number) => void
}) {
  const z = state[zone]
  const [draft, setDraft] = useState<number | null>(null)
  const egg = useIceCreamEgg()
  const target = draft ?? z.setpoint
  const changed = draft !== null && draft !== z.setpoint
  const step = (d: number) => {
    if (target === null) return
    setDraft(Math.min(z.max, Math.max(z.min, target + d)))
  }

  return (
    <div className="flex flex-col rounded-2xl border border-line p-4">
      <p className="text-[13px] font-bold text-muted">{ZONE_NAME[zone]}</p>
      <button
        className="tabular mt-1 self-start text-[32px] leading-none font-extrabold tracking-tight"
        onClick={zone === 'freezer' ? egg.tap : undefined}
        tabIndex={-1}
      >
        {z.current ?? '-'}
        <span className="text-lg font-bold text-muted">°C</span>
      </button>
      <p className="mt-1 min-h-4 text-xs break-keep text-muted">{egg.on ? '지선 님 아이스크림 지킴이' : '지금 온도'}</p>

      <p className="mt-4 mb-1.5 text-[13px] font-bold text-muted">설정 온도</p>
      <div className="flex items-center justify-between rounded-xl bg-sunken p-1">
        <IconButton
          aria-label={`${ZONE_NAME[zone]} 설정 온도 내리기`}
          className="text-ink active:bg-surface"
          disabled={disabled || target === null || target <= z.min}
          onClick={() => step(-1)}
        >
          <Minus size={18} strokeWidth={2.4} />
        </IconButton>
        <span className={cx('tabular text-[15px] font-bold whitespace-nowrap', changed && 'text-accent')}>
          {target ?? '-'}°C
        </span>
        <IconButton
          aria-label={`${ZONE_NAME[zone]} 설정 온도 올리기`}
          className="text-ink active:bg-surface"
          disabled={disabled || target === null || target >= z.max}
          onClick={() => step(1)}
        >
          <Plus size={18} strokeWidth={2.4} />
        </IconButton>
      </div>
      <p className="tabular mt-1.5 text-center text-xs text-faint">
        {z.min} ~ {z.max}°C
      </p>

      {changed && (
        <div className="mt-2 flex gap-1.5">
          <Button variant="ghost" size="md" className="px-3 whitespace-nowrap" onClick={() => setDraft(null)}>
            취소
          </Button>
          <Button
            size="md"
            className="flex-1 px-2 whitespace-nowrap"
            disabled={disabled}
            onClick={() => {
              if (draft !== null) onApply(draft)
              setDraft(null)
            }}
          >
            바꾸기
          </Button>
        </div>
      )}
    </div>
  )
}

function SwitchRow({
  title,
  hint,
  on,
  disabled,
  onToggle,
}: {
  title: string
  hint: string
  on: boolean | null
  disabled: boolean
  onToggle: (on: boolean) => void
}) {
  return (
    <label className="flex min-h-14 items-center gap-3 rounded-2xl border border-line px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-bold">{title}</p>
        <p className={cx('text-xs', on ? 'font-semibold text-accent' : 'text-muted')}>{on ? '켜져 있어요' : hint}</p>
      </div>
      <Switch checked={!!on} disabled={disabled || on === null} onChange={onToggle} aria-label={title} />
    </label>
  )
}

function doorInfo(s: FridgeState, now: number) {
  const changed = s.doorChangedAt ? Date.parse(s.doorChangedAt) : null
  const openFor = s.doorOpen && changed ? now - changed : 0
  return { changed, openFor, warn: openFor >= DOOR_WARN_MS }
}

/** 접힌 상태: 온도 두 개와 문 상태만. 누르면 펼친다 */
function SummaryCard({ state: s, now, onOpen }: { state: FridgeState; now: number; onOpen: () => void }) {
  const { openFor, warn } = doorInfo(s, now)
  const boost = [s.powerFreeze && '급속냉동', s.powerCool && '급속냉장'].filter(Boolean).join('·')
  return (
    <button
      onClick={onOpen}
      aria-haspopup="dialog"
      className={cx(
        'flex w-full items-center gap-3 rounded-card p-4 text-left shadow-card transition active:brightness-95',
        warn ? 'bg-urgent-soft' : 'bg-surface',
      )}
    >
      <span
        className={cx(
          'grid h-11 w-11 shrink-0 place-items-center rounded-2xl',
          warn ? 'bg-urgent text-on-accent' : s.doorOpen ? 'bg-ink text-on-ink' : 'bg-sunken text-muted',
        )}
      >
        {s.doorOpen ? <DoorOpen size={22} /> : <DoorClosed size={22} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="tabular text-[15px] font-bold">
          냉장 {s.cooler.current ?? '-'}°C · 냉동 {s.freezer.current ?? '-'}°C
        </p>
        <p className={cx('truncate text-xs', warn ? 'font-semibold text-urgent' : 'text-muted')}>
          {warn ? `${doorText(s)} · ${Math.floor(openFor / 60_000)}분째` : doorText(s)}
          {boost && !warn && <span className="font-semibold text-accent"> · {boost} 켜짐</span>}
        </p>
      </div>
      <ChevronRight size={18} className="shrink-0 text-muted" />
    </button>
  )
}

function DoorRow({ state: s, now }: { state: FridgeState; now: number }) {
  const { changed, openFor, warn } = doorInfo(s, now)
  return (
    <div className={cx('flex items-center gap-3 rounded-2xl p-4', warn ? 'bg-urgent-soft' : 'bg-bg')}>
      <span
        className={cx(
          'grid h-11 w-11 shrink-0 place-items-center rounded-2xl',
          warn ? 'bg-urgent text-on-accent' : s.doorOpen ? 'bg-ink text-on-ink' : 'bg-sunken text-muted',
        )}
      >
        {s.doorOpen ? <DoorOpen size={22} /> : <DoorClosed size={22} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cx('text-[15px] font-bold', warn && 'text-urgent')}>
          {doorText(s)}
          {warn && ` · ${Math.floor(openFor / 60_000)}분째`}
        </p>
        {warn && <p className="text-xs text-urgent/80">닫히면 자동으로 사라져요</p>}
        {changed && !warn && (
          <p className="text-xs text-muted">{s.doorOpen ? '방금 열렸어요' : `${ago(changed, now)} 닫혔어요`}</p>
        )}
      </div>
    </div>
  )
}

const TOKEN_PAGE = 'https://account.smartthings.com/tokens'

function ConnectCard({
  st,
  oauth,
  onConnected,
  onCancel,
}: {
  st: SmartThings
  oauth: boolean
  onConnected: () => void
  onCancel: () => void
}) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [manual, setManual] = useState(!oauth)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  const connectToken = () =>
    run(async () => {
      await st.connect(token)
      setToken('')
      setBusy(false)
      onConnected()
    })
  const connectOAuth = () => run(async () => location.assign(await st.oauthStart()))

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm break-keep text-muted">
        연결하면 냉장고 온도와 문 상태를 보고, 급속냉동을 켜거나 온도를 바꿀 수 있어요.
      </p>

      {oauth && (
        <Button disabled={busy} onClick={connectOAuth}>
          {busy && !manual ? '삼성 계정으로 가는 중…' : '삼성 계정으로 연결'}
        </Button>
      )}

      {manual ? (
        <div className="flex flex-col gap-3">
          <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
            <li>
              <a
                href={TOKEN_PAGE}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-accent"
              >
                스마트싱스 토큰 페이지
                <ExternalLink size={14} />
              </a>
              에서 삼성 계정으로 로그인
            </li>
            <li>새 토큰 만들기 → Devices 항목 모두 체크</li>
            <li>만든 토큰을 아래에 붙여 넣기</li>
          </ol>
          <Field label="토큰">
            <TextInput
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="예: 1a2b3c4d-…"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <Button
            variant={oauth ? 'secondary' : 'primary'}
            disabled={busy || token.trim().length < 20}
            onClick={connectToken}
          >
            {busy ? '연결하는 중…' : '토큰으로 연결'}
          </Button>
          <p className="text-xs break-keep text-muted">
            토큰은 우리 집 서버에만 저장되고 앱에서는 다시 볼 수 없어요. 토큰은 하루가 지나면 만료돼서 그때 새로 넣어야
            해요.
          </p>
        </div>
      ) : (
        <button className="self-center py-1 text-sm font-semibold text-muted" onClick={() => setManual(true)}>
          토큰으로 직접 연결하기
        </button>
      )}

      {error && <ErrorNote text={error} />}
      <button className="self-center py-1 text-[13px] text-muted" onClick={onCancel}>
        나중에 할게요
      </button>
    </div>
  )
}

function LinkCard({
  st,
  oauthLinked,
  oauthAvailable,
  linkedAt,
  now,
  onChanged,
}: {
  st: SmartThings
  oauthLinked: boolean
  oauthAvailable: boolean
  linkedAt: string
  now: number
  onChanged: () => void
}) {
  const { confirm, dialog } = useDialog()
  const left = Date.parse(linkedAt) + 24 * 3600_000 - now
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-bg p-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold">{oauthLinked ? '삼성 계정으로 연결됨' : '토큰으로 연결됨'}</p>
          <p className={cx('text-xs break-keep', oauthLinked ? 'text-muted' : 'font-semibold text-urgent')}>
            {oauthLinked
              ? '서버가 알아서 갱신해서 다시 연결하지 않아도 돼요'
              : left > 0
                ? `약 ${Math.max(1, Math.round(left / 3600_000))}시간 뒤 연결이 끊겨요`
                : '연결이 끊겼을 수 있어요'}
          </p>
        </div>
        <Button
          variant="danger"
          size="md"
          onClick={async () => {
            if (
              await confirm(
                '스마트싱스 연결을 해제할까요?',
                '저장된 연결 정보를 지워요. 다시 쓰려면 새로 연결해야 해요.',
                '연결 해제',
              )
            ) {
              await st.disconnect()
              onChanged()
            }
          }}
        >
          연결 해제
        </Button>
      </div>
      {!oauthLinked && oauthAvailable && (
        <Button variant="secondary" size="md" onClick={async () => location.assign(await st.oauthStart())}>
          삼성 계정으로 바꾸고 만료 없이 쓰기
        </Button>
      )}
      {dialog}
    </div>
  )
}

/** 성공 안내는 이만큼 뒤 저절로 사라진다 */
const NOTICE_MS = 4_000

/** 삼성 계정 로그인에서 돌아온 결과. 성공은 잠깐, 실패는 다시 연결할 수 있게 남겨 둔다 */
function Notice({ ok, text, st, onClose }: { ok: boolean; text: string; st: SmartThings; onClose: () => void }) {
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    if (!ok) return
    const t = setTimeout(() => close.current(), NOTICE_MS)
    return () => clearTimeout(t)
  }, [ok])
  return (
    <div
      role="status"
      className={cx(
        'flex items-center gap-2 rounded-2xl py-1.5 pr-1.5 pl-3 text-sm break-keep',
        ok ? 'bg-accent-soft font-semibold text-accent' : 'bg-expired-soft text-expired',
      )}
    >
      <p className="min-w-0 flex-1 py-1.5">
        {text}
        {!ok && (
          <button className="ml-1.5 font-bold underline" onClick={async () => location.assign(await st.oauthStart())}>
            다시 연결
          </button>
        )}
      </p>
      <IconButton aria-label="닫기" className={cx('h-9 w-9', ok ? 'text-accent' : 'text-expired')} onClick={onClose}>
        <X size={16} />
      </IconButton>
    </div>
  )
}

function ErrorNote({ text }: { text: string }) {
  return <p className="rounded-2xl bg-expired-soft p-3 text-sm text-expired">{text}</p>
}

function doorText(s: FridgeState): string {
  if (s.doorOpen === null) return '문 상태를 알 수 없어요'
  if (!s.doorOpen) return '문이 모두 닫혀 있어요'
  const open = (['cooler', 'freezer'] as const).filter((z) => s[z].doorOpen).map((z) => ZONE_NAME[z])
  return open.length ? `${open.join('·')} 문이 열려 있어요` : '문이 열려 있어요'
}

function ago(t: number, now = Date.now()): string {
  const min = Math.floor((now - t) / 60_000)
  if (min < 1) return '방금'
  if (min < 60) return `${min}분 전`
  const h = Math.floor(min / 60)
  return h < 24 ? `${h}시간 전` : `${Math.floor(h / 24)}일 전`
}

/** 이스터에그: 냉동실 온도를 1.5초 안에 세 번 누르면 3초 동안 아이스크림 안부를 전한다 */
function useIceCreamEgg() {
  const [on, setOn] = useState(false)
  const taps = useRef<number[]>([])
  const tap = () => {
    const now = Date.now()
    taps.current = [...taps.current.filter((t) => now - t < 1500), now]
    if (taps.current.length < 3) return
    taps.current = []
    setOn(true)
    setTimeout(() => setOn(false), 3000)
  }
  return { on, tap }
}
