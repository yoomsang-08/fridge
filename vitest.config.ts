import { defineConfig } from 'vitest/config'

// 앱 빌드 설정(vite.config.ts, PWA 플러그인 포함)과 따로 둔다. 테스트는 순수 로직만 검사한다
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // 날짜 계산이 기기 시간대에 흔들리지 않는지 확인하려고 한국 시간으로 고정
    env: { TZ: 'Asia/Seoul' },
  },
})
