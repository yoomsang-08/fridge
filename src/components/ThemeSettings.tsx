import { useRef } from 'react'
import { burst, eggToast } from '../lib/eggToast'
import { setThemePref, THEME_OPTIONS, useThemePref } from '../lib/theme'
import { Card, Segmented } from './ui'

/** 화면 밝기: 자동/밝게/어둡게. 이 기기에만 저장 */
export function ThemeSettings() {
  const pref = useThemePref()
  const flips = useRef<number[]>([])
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-extrabold">화면 밝기</h2>
        <Segmented
          value={pref}
          options={THEME_OPTIONS}
          onChange={(v) => {
            setThemePref(v)
            // 써니사이드업 팀 이스터에그: 3초 안에 다섯 번 바꾸면 한 줄
            if (burst(flips.current, Date.now(), 3000, 5)) eggToast('전등 스위치 놀이 들켰어요, 지선 님')
          }}
        />
      </div>
      <p className="mt-2 text-sm break-keep text-muted">
        자동은 폰·PC 설정을 따라가요. 밤에 불 끄고 볼 땐 어둡게가 눈이 편해요. 이 기기에만 적용돼요.
      </p>
    </Card>
  )
}
