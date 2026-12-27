# 실제 AI · 검색 · Notion 붙이기

기본 상태의 Figure-DB는 인터넷에 아무 요청도 보내지 않습니다. 외부 서비스가 들어갈 자리는 여섯 곳이고, 모두 `src/providers/types.ts`에 인터페이스로 정의되어 있습니다.

| 자리 | 인터페이스 | 기본값 | 고를 수 있는 것 | 쓰이는 곳 |
| --- | --- | --- | --- | --- |
| `vision` | `VisionProvider` | 로컬 윤곽 분석 (모델 없음) | Grounding DINO (v1 서버) | 사진 스캔 > 자동 탐지 |
| `matting` | `MattingProvider` | 단색 배경 지우기 | BiRefNet (v1 서버) | 박스 > 배경 지우고 저장 |
| `identify` | `IdentifyProvider` | 쓰지 않음 | Gemini 검색, Google Lens (v1 서버, **외부 전송·유료**) | 연결 안 한 박스 > 사진으로 제품 찾기 |
| `photos` | `PhotoProvider` | 쓰지 않음 | 사진장 (이 컴퓨터의 다른 앱, 읽기만) | 옆 패널 > 내가 찍은 사진, 컬렉션 > 안 찍음 |
| `search` | `ProductSearchProvider` | 지어낸 제품 24개 카탈로그 | | 피규어 추가 > 제품 찾기 |
| `sync` | `SyncProvider` | Notion 형식 파일 (전송 없음) | | 데이터 > 내보내기 > Notion |

위의 넷은 **데이터 > 연동**에서 고릅니다. 아래 둘은 코드에서 바꿉니다.

1. `src/providers/remote/` 아래에 인터페이스를 구현한 파일을 만든다.
2. `src/providers/index.ts`에서 해당 줄만 바꾼다.
3. `npm run build` 후 다시 켠다.

화면과 DB는 손댈 필요가 없습니다. 어댑터는 서버에서만 실행되므로 키가 브라우저로 나가지 않습니다.

## 예시 1. 기존 Figure-DB(v1) 서버의 AI 쓰기

v1은 저장하지 않는 AI API(`/api/detect`, `/api/matting`, `/api/identify`)를 엽니다. 구현은 `src/providers/remote/`의 `legacy-dino.ts`, `legacy-matting.ts`, `legacy-identify.ts`이고, 공통 부분은 `v1.ts`에 있습니다.

쓰는 방법:

1. v1 폴더(`figure-DB`)에서 서버를 켠다.
   ```powershell
   .\.venv\Scripts\uvicorn.exe backend.app.main:app --host 127.0.0.1 --port 8000
   ```
2. **데이터 > 연동**에서 쓸 것을 고른다. 연결 상태가 바로 아래에 나온다.

v1을 다른 주소에서 돌리면 v2를 켜는 터미널에서 `FIGURE_DB_V1_URL`을 정해 주세요. 사진을 보내는 주소이므로 내 컴퓨터 밖의 주소는 권하지 않습니다.

```powershell
$env:FIGURE_DB_V1_URL = "http://127.0.0.1:8001"
npm start
```

공통 동작:

- 사진을 보내기 전에 그 주소에 있는 것이 정말 Figure-DB v1이고 필요한 API가 있는지 확인합니다. 꺼져 있거나, 다른 프로그램이거나, 예전 버전이면 보내지 않고 이유를 알립니다.
- 탐지와 배경 지우기는 실패하면 **이유를 알리고 로컬 방식으로 대신 합니다**(`src/server/detect.ts`, `src/server/cutout.ts`). 고른 설정은 바꾸지 않으므로 다음에는 v1을 다시 시도합니다.
- v1에는 아무것도 저장되지 않습니다.

사진장은 v1과 별개입니다. 다른 포트에서 돌리면 `FIGURE_DB_SAJINJANG_URL`로 알려 주세요. `127.0.0.1`과 `localhost`만 받습니다.

### 탐지: Grounding DINO

포스터나 책에 인쇄된 그림으로 보이는 박스는 넣지 않고, 몇 개를 뺐는지 알립니다. **그래도 넣기**를 누르면 모두 들어갑니다. 이 확인은 v1에 `Qwen3-VL-2B-Instruct` 모델과 GPU가 있을 때만 됩니다. 없으면 찾은 박스를 모두 넣습니다.

진짜 v1 서버로 v1의 `samples` 3장을 찾아 본 결과입니다(2026-12-24). 이 원본 사진들에서는 실제 피규어를 하나도 놓치지 않았습니다. 다만 다시 압축된 `3.jpg`에서는 열둘 중 하나(치노 넨도로이드)를 놓쳤습니다. 빠진 것은 직접 그려 주세요.

| 사진 | 실제 피규어 | 찾은 박스 | 그림을 뺀 뒤 | 남은 오탐 |
| --- | --- | --- | --- | --- |
| `1.jpg` 하나만 선 사진 | 1 | 1 | 1 | 0 |
| `2.jpg` 포스터 앞 여섯 | 6 | 11 | 8 | 아크릴 그림 1, 옆 칸 피규어 1 |
| `3.jpg` 잡지 앞 열둘 | 12 | 22 | 12 | 0 |

그림을 가리는 기준을 이 사진들을 보고 정했으므로 다른 사진에서는 더 틀릴 수 있습니다. 잰 방법은 v1의 `TEST_LOG.md` 6장에 있습니다. 첫 탐지는 모델을 불러오느라 10~25초, 그다음부터는 한 장에 1초 안쪽입니다(시험한 PC 기준).

### 배경 지우기: BiRefNet

복잡한 배경 앞에서도 됩니다. 첫 번째는 6초쯤, 그다음부터는 한 개에 0.3초쯤입니다(시험한 PC 기준).

### 사진으로 제품 찾기: Gemini, Google Lens

**자른 박스 사진이 외부 회사로 나가고 요금이나 검색 횟수가 듭니다.** 그래서 기본값은 "쓰지 않음"이고, 켜도 버튼을 누를 때만 박스 하나를 보냅니다. 실패해도 저절로 다시 보내지 않습니다. 키는 v1의 `.env`에 있는 것을 v1이 씁니다. v2는 키를 읽지 않습니다.

자동 테스트는 v1의 응답 형식을 흉내 낸 가짜 서버(`tests/fake-v1.ts`)로 돕니다. 실제 Gemini와 Google Lens로는 아직 확인하지 않았습니다.

### 하나 더 붙이기

인터페이스를 구현한 파일을 만들고 `src/providers/index.ts`의 목록에 더하면 연동 화면에 나타납니다. 탐지와 배경 지우기는 **첫 번째가 기본값이자 실패했을 때 돌아오는 곳**이므로 로컬 구현을 맨 앞에 두세요.

```ts
export const visionProviders = [localVision, legacyDino, myDetector];
```

- `about`: 고르는 화면에 보일 한두 문장
- `check()`: 다른 서버가 필요할 때만. `{ ok: false, reason }`의 `reason`은 화면에 그대로 나오므로 사람이 읽을 문장으로 쓴다
- `stages`(탐지): 진행 창에 그대로 표시되는 단계
- `detect()`: 원본 사진 픽셀 기준 박스를 돌려준다. 그림으로 보이는 박스에는 `printed: true`를 붙인다. 오류를 던지면 로컬로 돌아간다

## 예시 2. 제품 검색

`search(query, limit)`가 `ProductHit[]`을 돌려주면 됩니다. 모르는 칸은 `''` 또는 `null`로 두세요. `category`는 `src/lib/domain.ts`의 `CATEGORIES` 중 하나여야 합니다. 사용자가 글자를 칠 때마다 호출되므로 유료 API를 붙일 때는 결과를 기억해 두거나 호출 횟수를 제한하는 편이 좋습니다.

## 예시 3. Notion에 실제로 보내기

기본 구현(`src/providers/local/notion.ts`)이 이미 Notion API 형식의 `database.properties`와 `pages[].properties`를 만듭니다. **새 데이터베이스를 만들 때의 열 구성**입니다. 실제 어댑터는 그 결과를 받아 전송만 하면 됩니다.

1. Notion에서 통합(Integration)을 만들고 대상 데이터베이스에 연결한다.
2. `notionDryRun.push(items)`로 내용을 만든다.
3. 페이지마다 `POST https://api.notion.com/v1/pages`를 호출한다. 초당 3회 제한이 있으니 간격을 둔다.
4. `{ dryRun: false, database, pages }`를 돌려준다.

이미 쓰던 `GOODS LIST`에는 그대로 보내지 마세요. 열과 선택지 이름이 다릅니다(`예약중`↔`예약`, `경품 피규어`↔`경품피규어`, `작품`↔`관련 작품`). 그쪽 선택지에 맞춘 것은 **내보내기 > 기존 Figure-DB CSV**입니다. 다만 그쪽에 없는 종류와 `위시` 상태는 적은 그대로 들어가니, 넣기 전에 확인하세요. 이미 있는 행을 가려 가며 보내는 기능은 v1의 Notion 내보내기에 있습니다.

지금의 내보내기 버튼은 GET 요청이라 누를 때마다 실행됩니다. 실제로 전송하는 어댑터를 붙일 때는 `src/app/api/export/route.ts`의 `notion` 분기를 POST 라우트로 옮겨 실수로 두 번 보내지 않게 하세요.

## 키 보관

이 프로젝트는 `.env`를 요구하지도 읽지도 않습니다. 키가 필요한 어댑터를 만들 때는 실행하는 터미널의 환경 변수에서 읽는 방법을 권합니다.

```powershell
$env:NOTION_TOKEN = "..."
npm start
```

어댑터에서는 `process.env.NOTION_TOKEN`으로 읽습니다. `NEXT_PUBLIC_`으로 시작하는 이름은 브라우저로 나가므로 쓰지 마세요.
