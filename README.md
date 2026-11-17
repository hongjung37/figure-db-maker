# Figure-DB

진열장 1칸 단위 사진을 업로드하면 **로컬 비전 모델(Grounding DINO + BiRefNet)** 로 피규어를 자동 탐지·누끼 크롭하고, **플러그인 검색(Gemini Search Grounding / SerpAPI Google Lens)** 으로 제품을 식별해 **웹 대시보드 + Notion DB**로 관리하는 오픈소스 컬렉션 툴입니다.

## 주요 기능

1. **진열장 스캔 & 캔버스 보정**
   - EXIF 회전 자동 보정 + `Grounding DINO` 객체 탐지 + `rembg (birefnet-general-lite)` 3D 전경 누끼
   - 웹 캔버스에서 배경 포스터/옆 칸 오탐 박스 **× 클릭 삭제**, 누락 개체 **새 박스 드래그 추가**, 커스텀/오비츠 바디 개체는 **영역 재지정(헤드만 크롭)** 지원
2. **SearchProvider 플러그인 구조**
   - `Gemini Search Grounding`: 한국어 캐릭터명·작품명·종류 분류 및 일반/가챠 피규어 1차 일괄 식별
   - `SerpAPI Google Lens`: 공식 상품 썸네일 포함 정밀 재검색
3. **웹 대시보드 & Export**
   - 진열장 사진 위 클릭 가능한 **진열장 맵 뷰** + 인라인 편집 테이블
   - **CSV / JSON 다운로드** 및 **Notion Database 내보내기** (`관련 작품` Relation 자동 매칭 지원)

## 환경 설정

1. 가상환경에 패키지 설치 (`requirements.txt` 참고, RTX 50 시리즈는 CUDA 12.8 PyTorch 먼저 설치)
2. `.env.example`을 복사해 `.env` 생성 후 키 입력:
   ```env
   GEMINI_API_KEY=...
   SERPAPI_API_KEY=...
   NOTION_TOKEN=
   NOTION_DATABASE_ID=
   ```

## 실행 방법

터미널 1 (백엔드 FastAPI):
```powershell
.\.venv\Scripts\uvicorn.exe backend.app.main:app --reload --host 127.0.0.1 --port 8000
```

터미널 2 (프론트엔드 Vite):
```powershell
cd frontend
npm run dev
```

브라우저에서 `http://127.0.0.1:5173` 접속.
