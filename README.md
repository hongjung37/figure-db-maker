# Figure-DB (v1) — AI 백엔드

진열장 사진에서 피규어를 찾고(Grounding DINO), 배경을 지우고(BiRefNet), 제품을 식별하는(Gemini Search Grounding / SerpAPI Google Lens) 로컬 서버입니다.

컬렉션 관리 화면, 백업, 내보내기는 [`figure-db-v2`](figure-db-v2/README.md)가 맡습니다. 이 저장소의 역할은 **v2 같은 다른 프로그램이 부르는 AI API**이고, 예전 v1 화면(스캔·검수·대시보드·Notion 내보내기)도 그대로 남아 있습니다.

## AI API (아무것도 저장하지 않습니다)

모두 `multipart/form-data`이고 사진은 `file` 칸에 넣습니다.

| 주소 | 하는 일 | 추가 칸 | 응답 |
| --- | --- | --- | --- |
| `POST /api/detect` | 피규어 박스 찾기 | `box_threshold`(0.05~0.95, 기본 0.28), `prompt`(선택), `check_printed`(기본 `false`) | `{width, height, box_threshold, printed_checked, boxes: [{box: [x1,y1,x2,y2], score, label, printed, printed_score}]}` |
| `POST /api/matting` | 배경 지우기 | `background`: `transparent`(기본, PNG) 또는 `white`(JPEG) | 이미지 |
| `POST /api/identify` | 자른 사진으로 제품 후보 찾기. **유료 API를 부릅니다** | `provider`: `gemini`(기본) / `serpapi` / `both`, `top_k`(1~5) | `{candidates: [...], errors: {provider: 이유}}` |
| `GET /api/capabilities` | 장치, 모델이 올라와 있는지, 키가 설정된 식별기 | | JSON |

- 박스 좌표는 EXIF 회전을 바로잡은 사진의 픽셀 기준입니다. 응답의 `width`·`height`가 그 크기입니다.
- `check_printed=true`면 박스마다 포스터·잡지·아크릴에 인쇄된 그림인지 표시합니다. 박스를 빼지는 않습니다. 확인하지 못했으면 `printed_checked`가 `false`이고 `printed`는 `null`입니다([그림 가리기](#그림-가리기)).
- `both`는 한쪽이 실패해도 다른 쪽 후보를 돌려주고, 실패한 이유를 `errors`에 담습니다. 둘 다 실패하면 502입니다.
- 사진 한 장은 40MB까지입니다(`FIGURE_DB_MAX_UPLOAD_MB`). 이미지가 아니면 400, 너무 크면 413입니다.

```powershell
curl.exe -F "file=@samples/3.jpg" http://127.0.0.1:8000/api/detect
```

v2는 `/api/detect`, `/api/matting`, `/api/identify`를 씁니다. 다시 빌드하지 않은 예전 v2는 `POST /api/scenes` 후 `DELETE`하는 방식으로 계속 동작합니다.

### 그림 가리기

Grounding DINO는 피규어 뒤에 세워 둔 포스터나 잡지 속 캐릭터도 피규어로 잡습니다. `check_printed`를 켜면 박스를 잘라 이 컴퓨터의 `Qwen3-VL-2B-Instruct`에 "인쇄된 그림인가, 입체인가"를 묻습니다. 밖으로 보내는 것은 없습니다.

- GPU가 있을 때만 돕니다. VRAM을 4.7GB쯤 더 쓰고, 한 장에 0.2~0.5초가 더 걸립니다.
- 4GB가 넘는 모델이라 저절로 내려받지 않습니다. 없으면 확인을 건너뛰고 탐지 결과만 돌려줍니다. 받으려면:
  ```powershell
  .\.venv\Scripts\hf.exe download Qwen/Qwen3-VL-2B-Instruct
  ```
- 배경 지우기를 처음 쓸 때는 이 모델을 잠시 내려 VRAM을 비웁니다. 다음 탐지 때 다시 올립니다.
- 완벽하지 않습니다. 잰 결과와 한계는 [TEST_LOG.md](TEST_LOG.md) 6장에 있습니다.

## 설치

1. RTX 50 시리즈는 CUDA 12.8 PyTorch를 먼저 설치합니다.
   ```powershell
   .\.venv\Scripts\pip.exe install torch torchvision --index-url https://download.pytorch.org/whl/cu128
   ```
2. 나머지를 설치합니다.
   ```powershell
   .\.venv\Scripts\pip.exe install -r requirements.txt
   ```
3. 식별이나 Notion을 쓰려면 `.env.example`을 `.env`로 복사해 키를 넣습니다. 탐지와 누끼는 키 없이 동작합니다.

`requirements.txt`는 누끼를 GPU로 돌리는 `onnxruntime-gpu==1.22.0`을 설치합니다. GPU가 없으면 파일 안의 안내대로 `onnxruntime`으로 바꾸세요. `poc/` 스크립트를 돌리려면 `requirements-poc.txt`도 설치합니다.

## 실행

```powershell
.\.venv\Scripts\uvicorn.exe backend.app.main:app --host 127.0.0.1 --port 8000
```

v1 화면까지 쓰려면 다른 터미널에서 프런트엔드를 켜고 `http://127.0.0.1:5173`을 엽니다.

```powershell
cd frontend
npm run dev
```

첫 탐지는 모델을 올리느라 10~25초 걸리고, 그 뒤로는 한 장에 0.2~0.3초입니다. 누끼는 처음 3초, 그 뒤 한 개에 0.2초입니다(RTX 5070 Ti 기준).

## 설정 (환경 변수)

| 이름 | 기본값 | 내용 |
| --- | --- | --- |
| `FIGURE_DB_DATA` | `data` | DB와 사진을 두는 폴더. 시험할 때 다른 폴더를 주면 실제 데이터를 건드리지 않습니다 |
| `FIGURE_DB_ENV_FILE` | `.env` | 키를 읽을 파일. 키와 `GEMINI_MODEL`은 고치면 바로 반영되고, 나머지 설정은 서버를 다시 켜야 합니다. 셸에 같은 이름의 환경 변수가 있으면 그쪽을 씁니다 |
| `FIGURE_DB_ALLOWED_ORIGINS` | (없음) | 브라우저에서 이 API를 직접 부를 수 있는 출처를 더합니다. 쉼표로 구분 |
| `FIGURE_DB_ALLOWED_HOSTS` | (없음) | 받아들일 Host를 더합니다. 다른 기기에서 접속하게 열 때만 씁니다 |
| `FIGURE_DB_MAX_UPLOAD_MB` | `40` | 사진 한 장의 최대 크기 |
| `FIGURE_DB_MATTING_DEVICE` | `auto` | `auto`는 VRAM이 12GB 이상이면 GPU, 아니면 CPU. `gpu`·`cpu`로 고정할 수 있습니다 |
| `FIGURE_DB_MATTING_GPU_MB` | `6144` | 누끼가 쓸 VRAM 상한. 4096에서는 실행에 실패했습니다 |
| `FIGURE_DB_PRINTED_CHECK` | `auto` | `off`면 그림 가리기를 쓰지 않습니다 |
| `GEMINI_MODEL` | `gemini-3.8-flash` | 식별에 쓸 Gemini 모델 |
| `FIGURE_DB_API` | `http://127.0.0.1:8000` | (프런트엔드) 백엔드를 다른 포트에서 켰을 때 |

## 보안

- 서버는 `127.0.0.1`에서만 받도록 켜세요. 로그인 기능이 없습니다.
- 다른 웹페이지가 이 API를 부르지 못하게 `Origin`과 `Host`를 확인합니다. 허용 목록에 없는 출처는 403, 모르는 Host는 400입니다. 서버끼리의 호출(v2, `curl`)처럼 `Origin`이 없는 요청은 그대로 받습니다.

## Notion 내보내기

v1 화면의 대시보드에서 보냅니다. `.env`의 `NOTION_TOKEN`과 `NOTION_DATABASE_ID`를 쓰거나 창에 직접 넣습니다. 통합(Integration)은 대상 데이터베이스와 "관련 작품"이 가리키는 데이터베이스 **둘 다**에 추가해야 합니다.

- 보내기 전에 Notion의 기존 행을 읽습니다. 종류가 같고 제목이나 캐릭터가 겹치는 행이 있으면 만들지 않고 그 행의 링크를 보여 줍니다. 그래도 만들려면 "비슷한 행이 있어도 새로 생성"을 켭니다.
- 이름이 전혀 다르게 적힌 행(예: 영어 상품명과 한국어 이름)은 알아보지 못합니다.
- 관련 작품은 제목이 같은 하나에만 잇습니다. 같은 제목이 본편과 하위 시즌에 모두 있으면 본편에 잇고, 정하지 못하면 비워 두고 알려 줍니다.

## v1 화면에서 달라진 점

- 사진이나 확정한 피규어를 지우기 전에 확인 창이 뜹니다. API로는 확정 피규어가 묶인 사진을 `?force=true` 없이 지울 수 없습니다(409).
- 가격·위치를 비우면 실제로 비워집니다.
- "남은 박스 일괄 식별"은 아직 식별하지 않은 박스만 돌립니다. 일부가 실패하면 몇 개가 왜 실패했는지 알려 줍니다.
- Gemini와 Lens 후보가 서로를 덮어쓰지 않고 함께 남습니다.
- 박스를 지우거나 영역을 다시 잡으면 예전 크롭 파일도 지워지고, 새 크롭은 새 주소로 저장됩니다.
- 검색이나 다른 박스 삭제로 입력 중이던 값이 지워지지 않습니다.
- CSV에서 `=`, `+`, `-`, `@`로 시작하는 글자 앞에는 `'`가 붙습니다. 엑셀이 수식으로 실행하지 않게 하려는 것이고, v2로 가져오면 떼어집니다.

## 테스트

```powershell
.\.venv\Scripts\pip.exe install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest backend/tests
```

테스트는 임시 폴더만 쓰고, GPU 모델과 유료 API를 부르지 않습니다(가짜로 바꿔 돌립니다). 진짜 모델로 확인한 기록은 [TEST_LOG.md](TEST_LOG.md)에 있습니다.

실제 데이터를 건드리지 않고 서버를 띄워 보려면:

```powershell
$env:FIGURE_DB_DATA = "$env:TEMP\figure-db-try"; $env:FIGURE_DB_ENV_FILE = "$env:TEMP\none.env"; .\.venv\Scripts\uvicorn.exe backend.app.main:app --host 127.0.0.1 --port 8011
```
