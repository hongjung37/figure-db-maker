# Figure-DB v2

피규어 컬렉션 DB. Next.js 16(App Router) · React 19 · TypeScript · Tailwind 4 · libSQL + Drizzle. 100% 로컬에서 돈다.
**이미 동작하는 앱이다. 새로 만들지 말고 기존 구조 위에서 고친다.** 목표는 커뮤니티에 공개할 수 있는 완성도다.
사용자와는 한국어로 이야기한다.

먼저 읽을 것: `README.md`, `docs/PROVIDERS.md`, `src/lib/domain.ts`, `src/server/schema.ts`, `src/providers/types.ts`.
Next.js 코드를 쓰기 전에는 `AGENTS.md`의 안내대로 `node_modules/next/dist/docs/`의 해당 문서를 읽는다(`AGENTS.md`는 `next dev`가 만들고, 지워도 다시 생긴다).

## 절대 규칙

1. 유료 외부 API를 호출하지 않는다. 기본값은 100% 로컬이다. `.env`는 상위 폴더 것까지 읽지도 요구하지도 않는다.
2. `data/`에는 사용자의 실제 DB와 사진이 있다. 지우거나 초기화하지 않는다. 시험은 다른 데이터 폴더와 포트로 한다.
   ```powershell
   $env:FIGURE_DB_DATA="node_modules/.tmp-data"; npx next dev -H 127.0.0.1 -p 3211
   ```
3. 3210 포트에 사용자가 켜 둔 서버가 있을 수 있다. `npm run build`는 그 서버가 쓰는 `.next`를 덮어쓰므로, 빌드 전에 서버를 꺼 달라고 한다. 마음대로 종료하지 않는다.
4. TODO 껍데기, 동작 안 하는 버튼, 가짜 성공 메시지 금지.
5. 커밋과 푸시는 사용자가 요청할 때만 한다.
6. 상위 폴더 `figure-DB`는 기존 v1(FastAPI + Vite + Grounding DINO)이다. 읽기만 하고 수정하지 않는다. v1 서버는 시험할 때 직접 켜도 된다(사용자가 허락함). 그냥 켜면 v1의 `.env`를 읽고 v1의 `data/`에 쓰므로, `FIGURE_DB_DATA`를 임시 폴더로, `FIGURE_DB_ENV_FILE`을 없는 파일로 주고 켠다(명령은 상위 `README.md`의 테스트 절). `dotenv.load_dotenv`를 빈 함수로 바꾸는 예전 방법으로는 이제 키를 막지 못한다. `HF_HUB_OFFLINE=1`이면 받아 둔 모델만 쓴다.

데이터 손실이나 v1 수정이 걸린 결정만 묻고, 사소한 결정은 스스로 한다. 확인하지 못한 것은 확인하지 못했다고 말한다.

## 검사

작업 하나가 끝날 때마다 `typecheck`와 `test`를 돌리고 화면을 직접 띄워 본다. 전부 끝나면 `build`와 `smoke`까지 통과시킨다.

```powershell
npm run typecheck
npm test                                    # 단위 테스트 (vitest)
npm run test:e2e                            # Playwright. 서버를 스스로 켠다
npm run smoke -- http://127.0.0.1:3211      # 반드시 시험용 데이터 폴더로 켠 서버에
```

- E2E는 `scripts/e2e-server.mjs`가 3212 포트, `node_modules/.tmp-e2e` 데이터, `.next-e2e` 빌드 폴더로 따로 켠다. 윈도우에서는 깔려 있는 Edge를 쓴다(`E2E_CHANNEL`로 바꾼다).
- 일부만: `npx playwright test planner`. 백업 시험은 DB 전체를 바꾸므로 다른 것이 끝난 뒤 돈다. 이것만 돌리려면 `npx playwright test --project=backup --no-deps`.
- E2E는 테스트마다 자기 데이터를 만든다(`e2e/helpers.ts`). 전체 개수를 세는 검사는 `backup`에서만 한다.
- `FIGURE_DB_DIST`를 주면 빌드 폴더가 바뀐다. 3210 서버를 끄지 않고 빌드가 되는지만 볼 때 쓴다.
  ```powershell
  $env:FIGURE_DB_DIST=".next-e2e"; npm run build
  ```
- `start.bat`은 `.next\BUILD_ID`가 있으면 다시 빌드하지 않는다. 코드를 바꿨으면 `npm run build`를 해야 3210에 반영된다.

## 구조

| 폴더 | 내용 |
| --- | --- |
| `src/lib` | 화면과 무관한 순수 로직. **새 로직은 여기에 두고 테스트를 붙인다** |
| `src/lib/art` | 샘플 피규어 SVG |
| `src/server` | DB, 저장, 시드, 백업 |
| `src/app/api` | 라우트. 오류 처리는 `server/http.ts`의 `route()`가 맡는다 |
| `src/client` | 화면에서 쓰는 훅(데이터, 되돌리기, 자동 저장) |
| `src/components` | 화면 |
| `src/providers` | 외부 서비스 자리. **실제 연동은 `index.ts`에서만 바꾼다** |

## 이미 밟은 함정

- **`data` 폴더 이름:** 상위 `.gitignore`의 `data/` 규칙이 하위 폴더에도 걸린다. `src` 안에 `data` 폴더를 만들면 git에서 빠지고 Tailwind 스타일도 안 먹는다. 데이터 화면이 `transfer` 폴더에 있는 이유다.
- **초성 검색:** `src/lib/text.ts`의 `norm()`에 NFKC를 쓰면 안 된다. ㄱ이 다른 코드로 바뀐다.
- **libSQL 연결은 하나만 쓴다.** 트랜잭션 안에서는 반드시 `tx`만 쓴다. `server/queue.ts`가 요청을 줄 세우고, 안에서 바깥 `db`를 부르면 멈추는 대신 오류를 낸다.
- **DB 파일은 바꿔치기할 수 없다.** 윈도우의 libSQL은 `close()` 뒤에도 프로세스가 끝날 때까지 파일을 놓지 않는다. 복원을 트랜잭션으로 하는 이유이고, 테스트 임시 폴더를 `tests/global-setup.ts`에서 지우는 이유다.
- **vitest를 4로 낮추면** npm 10에서 설치가 깨진다.
- **스키마를 바꾸면** `drizzle-kit`을 설치해 `npm run db:generate`로 마이그레이션을 만든다. 기존 SQL 파일은 고치지 않는다. **`src/lib/backup.ts`의 `rows`에도 같은 열을 `.default()`와 함께 더한다.** 빠뜨리면 `tests/backup.test.ts`가 실패한다.
- **`proxy.ts`를 지나는 요청은 본문이 메모리에 쌓이고 `proxyClientMaxBodySize`에서 말없이 잘린다.** 그래서 `/api/backup/inspect`는 matcher에서 빼고 라우트가 `refusal()`을 직접 부른다. matcher에서 경로를 더 뺄 때는 그 라우트에도 같은 검사를 넣는다.
- **`fetch`의 keepalive 본문은 64KB까지다.** `client/api.ts`가 큰 본문에서는 끈다.
- **끌기는 손을 뗀 이벤트의 좌표로 판단한다.** 빠르게 끌면 마지막 `pointermove`가 아직 state에 없다.
- **자동 저장은 `client/autosave.ts`의 `useAutosave`를 쓴다.** 저장 중에 되돌리는 경우까지 처리한다. 편집 화면은 목록을 통째로 저장하므로, 전에 읽어 둔 값으로 열거나 밖에서 바뀐 것을 모른 채 저장하면 그 변경이 지워진다. 새로 읽은 값으로 열고(`useScene`, `useFreshCabinets`), 열려 있는 동안 바뀐 것은 `rebase`로 받는다.
- **사진 주소는 영구 캐시된다.** 같은 이름의 파일을 다른 내용으로 덮어쓰지 않는다.
- **동작 줄이기 설정에서는 크기를 바꾼 직후에 재면 예전 값이 나온다.** 전역 규칙이 아주 짧은 전환을 걸기 때문이다. 재야 하는 요소에는 `transition-none`을 준다.
- **`fieldset`은 내용보다 좁아지지 않는다.** 모바일에서 넘치면 `min-w-0`을 준다.
- **화면 폭 단계(`--breakpoint-*`)는 rem으로 쓴다.** px를 섞으면 Tailwind가 순서를 틀린다.
- **배치와 사진 화면을 CSS `zoom`으로 키우지 않는다.** 끌기 좌표가 어긋난다.
- **모바일 넘침 검사에 `innerWidth`를 쓰지 않는다.** 휴대폰 흉내에서는 넘친 만큼 함께 커진다.
- `npm install`은 프로젝트 폴더에서 돌리는지 먼저 확인한다. `node_modules` 안에서 돌리면 그 패키지가 망가진다.

## 디자인

- 음반장. 피규어 한 점이 재킷 한 장, 작품이 앨범이다. 밝은 화면은 흰 종이와 남색 잉크, 어두운 화면은 재킷에만 불이 켜진 방.
- 피규어는 `Cover`로 그린다. 정사각 재킷 왼쪽에 작품 이름을 적은 띠지를 두른다. 색(`--cover-*`, `--band-*`)은 작품마다 하나씩 `lib/cover.ts`의 `assignCovers()`가 정하고, 테마가 바뀌어도 그대로다. 띠지 글은 `obiOf()`가 맞춘다. 길면 간격, 크기 순으로 줄이고 그래도 넘치면 낱말 끝에서 끊는다.
- 사진도 샘플 그림도 없는 피규어의 재킷은 이름을 크게 앉힌 글자 표지다. 짜임은 `lib/lettering.ts`가 피규어의 id만 보고 정하므로 어디서나 같은 모양이다. 폭 100px 아래에서는 첫 글자만 남는다. 진열장, 쇼케이스 카드, 표는 `FigureArt`의 실루엣을 그대로 쓴다.
- 붉은 띠지 색(`--obi`)은 지금 고른 것과 가장 높은 곳에만 쓴다.
- 홈과 컬렉션에서 피규어를 누르면(`pick`) 옆 패널(`Inspector`)에 펼치고, 목록은 그대로 둔다. 폭 1280px 아래에서는 창으로 연다. 고치는 창(`openFigure`)은 패널의 고치기 버튼이나 표, 배치, 사진에서 연다.
- 메뉴는 왼쪽 세로줄, 1024px 아래에서는 아래쪽 탭이다. 세로줄은 232px를 넘기지 않는다. 넓히면 `wide.spec`이 실패한다.
- 홈의 곡선은 `lib/flow.ts`가 계산한다. 점 사이는 이웃한 값을 벗어나지 않게 잇는다. 구매가와 키는 최근 30개만, 쓴 돈 누적은 전부 그린다.
- 통계 화면(`components/stats`)의 숫자는 `lib/yearly.ts`가 센다. 돈은 낸 해에, 개수와 평균은 산 해에 넣는다. 구매일이 없으면 결제 내역도 없으므로 '연도 모름' 줄에 구매가로 넣는다. 막대, 표, 나눠 본 것의 합이 늘 같아야 한다.
- 굿즈는 `figures` 표에 `category: 'goods'`로 함께 두고, 종류는 `subtype`, 묶어 적은 개수는 `quantity`에 적는다. `price`는 그 수량을 모두 합친 값이다. 새 화면을 만들 때는 `isGoods`로 굿즈를 넣을지 정한다.
  - 컬렉션은 탭(`tab=goods`)으로 나눈다. 통계는 셋(전체, 피규어, 굿즈)으로 나눠 보고 개수와 한 개 평균은 수량으로 센다. 찾기에는 둘 다 나온다.
  - 홈은 피규어만 센다. 다가오는 일정에만 굿즈를 함께 넣는다. 배치의 미배치 목록과 사진 연결에는 이름으로 찾았을 때만 나온다. 공유 페이지에는 진열장에 놓은 굿즈만, 진열장을 보여 줄 때 나간다.
  - 굿즈에만 있는 작품의 재킷 색은 이름만 보고 정한다(`assignCovers`의 `later`). 굿즈를 더해도 피규어의 색이 바뀌지 않는다.
- 옆으로 넘기는 칸은 `useSideways`와 `Turns`를 쓰고, 재킷이 반만 걸치지 않게 폭을 맞춘다.
- 스크롤바는 `globals.css`에서 한꺼번에 정한다. 페이지 스크롤바 바로 옆에 서는 칸에는 `bar-on-hover`를 준다.
- 색은 `globals.css`의 토큰만 쓴다. 보라색 그라데이션과 똑같은 둥근 카드 나열 금지.
- 글꼴은 SUIT를 쓰고 굵기로 구분한다. 함렛은 띠지와 쇼케이스 카드에만 쓴다.
- 문구는 짧은 한국어로 쓰고 조사는 `josa()`로 맞춘다.
- 두 테마와 폭 390px 모바일에서 모두 확인한다. 홈·컬렉션·배치를 고쳤으면 2560px(`wide:` 단계)도 본다.

## 백업과 복원

`lib/backup.ts`가 형식·검사·비교, `server/backup.ts`가 파일과 DB를 맡는다. 순서는 이렇다.

1. zip을 `data/restore-tmp/<토큰>`에 풀며 sha256까지 확인하고, 무엇이 바뀌는지 보여 준다. 여기까지는 아무것도 바꾸지 않는다.
2. 확인한 뒤 데이터가 바뀌었으면 409로 멈추고 다시 보여 준다.
3. 지금 상태를 `data/backups/before-restore-*.zip`으로 저장하고 다시 읽어 확인한다. 실패하면 시작하지 않는다.
4. 새 사진을 복사하고, 한 트랜잭션에서 표를 교체한 뒤 백업과 같은지 비교한다. 실패하면 롤백하고 복사한 사진을 지운다.

저장본은 저절로 지우지 않는다. 형식이 예전 프로그램에서 읽을 수 없게 바뀌면 `BACKUP_VERSION`을 올린다.

## 알려진 한계

- 기본 탐지기는 윤곽 분석이다. `../samples` 3장 중 1장만 성공한다(포스터 앞에 여럿이 선 2장 실패).
- v1 Grounding DINO는 같은 3장의 원본에서 실제 피규어를 모두 찾는다. 다시 압축된 3번에서는 하나를 놓쳤다(점수 0.300 → 0.259, 문턱 0.28). 인쇄된 그림을 뺀 뒤 남는 오탐은 2번 2개(아크릴 그림, 옆 칸 피규어), 3번 0개다. 2026-12-24에 진짜 v1로 확인했다. 그림을 가리는 기준을 이 사진들로 정했으므로 처음 보는 사진의 성능은 모른다.
- v1 연동의 자동 테스트는 가짜 서버(`tests/fake-v1.ts`)로 돈다. 사진으로 제품 찾기(Gemini, Google Lens)는 유료라 진짜로 불러 본 적이 없다.
- 4K를 배율 100%로 쓰면 자리는 채우지만 글자는 작다. 브라우저 배율을 쓰면 된다.
