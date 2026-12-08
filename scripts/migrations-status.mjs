// 마이그레이션 적용 기록 도우미 (DB에 직접 접속하지 않고 SQL만 만들어 줍니다)
//   node scripts/migrations-status.mjs            미적용 번호 확인용 SQL 출력
//   node scripts/migrations-status.mjs --record 0029 0030   실행 후 기록할 INSERT 출력
//   node scripts/migrations-status.mjs --record-all          파일 전체를 한 번에 기록(이미 다 실행했을 때만)
// 출력된 SQL을 Supabase 대시보드 > SQL Editor 에 붙여넣어 실행합니다.
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'migrations')
const files = readdirSync(dir)
  .map((f) => f.match(/^(\d{4})_(.+)\.sql$/))
  .filter(Boolean)
  .map((m) => ({ version: m[1], name: m[2] }))
  .sort((a, b) => a.version.localeCompare(b.version))

const esc = (s) => s.replace(/'/g, "''")
const args = process.argv.slice(2)

const insert = (list) =>
  list.length === 0
    ? '-- 기록할 번호가 없습니다'
    : `insert into schema_migrations (version, name) values\n${list
        .map((f) => `  ('${f.version}', '${esc(f.name)}')`)
        .join(',\n')}\non conflict (version) do nothing;`

if (args[0] === '--record-all') {
  console.log(insert(files))
} else if (args[0] === '--record') {
  const want = args.slice(1)
  const picked = want.map((v) => files.find((f) => f.version === v))
  const missing = want.filter((_, i) => !picked[i])
  if (want.length === 0 || missing.length) {
    console.error(`파일이 없는 번호: ${missing.join(', ') || '(번호를 적어 주세요)'}`)
    process.exit(1)
  }
  console.log(insert(picked))
} else {
  console.log('-- 아래를 SQL Editor 에서 실행하면 "아직 기록되지 않은 번호"가 나옵니다.')
  console.log('-- (schema_migrations 표가 없다는 오류가 나면 0028 부터 실행하세요)')
  console.log(
    `select v.version, v.name from (values\n${files
      .map((f) => `  ('${f.version}', '${esc(f.name)}')`)
      .join(',\n')}\n) as v(version, name)\nleft join schema_migrations m on m.version = v.version\nwhere m.version is null\norder by v.version;`,
  )
}
