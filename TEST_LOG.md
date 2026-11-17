# Figure-DB 테스트 및 검증 기록

테스트 일시: 2026-11-17  
테스트 환경: Windows / Python 3.11.9 (`.venv`) / PyTorch `2.11.0+cu128` / NVIDIA GeForce RTX 5070 Ti (16GB) / Node `v24.19.0`

---

## 1. Phase 1 PoC: 로컬 탐지 · 크롭 · 누끼 검증 (`samples/1.jpg`, `2.jpg`, `3.jpg`)

### 1-1. 전처리
- `1.jpg`, `2.jpg`가 EXIF 회전 정보로 인해 원본 픽셀 기준 90도 회전되어 있어 `PIL.ImageOps.exif_transpose()`를 파이프라인 최상단에 고정 적용함.

### 1-2. 객체 탐지 엔진 비교 (`Grounding DINO` vs `YOLO-World`)
| 샘플 | `답지.txt` 기준 실제 피규어 | `Grounding DINO` (`box_threshold=0.28`) | `YOLO-World` (`yolov8s-worldv2.pt`) |
| :--- | :--- | :--- | :--- |
| `1.jpg` | 천사경찰 엘 (1개) | **1개 탐지** (정답 포착) | **0개 탐지** (실패) |
| `2.jpg` | 메구밍 스케일, 루이즈 넨도, 일레이나 넨돌, 신쿠 넨돌, 치노 넨도(오비츠), 일레이나 스케일 (6개) | **11개 탐지** (실제 6개 100% 포착 + 위·아래 칸 및 뒤 포스터 오탐 5개) | **10개 탐지** (메구밍 스케일 누락) |
| `3.jpg` | 플럼 치노·코코아 스케일, 넨도 5종, 캡슐 3종 + 티피 (10~11개체) | **22개 탐지** (실제 피규어 전부 포착, 페어는 각 인물로 2박스 + 뒤 잡지·클리어파일·캔뱃지 일러스트 오탐 10개) | **17개 탐지** |

- **결론**: 재현율(Recall)이 훨씬 안정적인 **`Grounding DINO` 채택**. 단, 진열장 뒤쪽 2D 일러스트 굿즈·옆 칸 오탐이 함께 잡히므로 **웹 캔버스 검수 단계에서 X 클릭으로 먼저 제거한 뒤 검색 API를 호출**하도록 설계함.

### 1-3. 누끼(`rembg`) 모델 비교
- `isnet-anime`: 2D 일러스트 학습 모델이라 3D 넨도로이드(`3.jpg` 샤로)의 본체를 지워버리고 뒤쪽 2D 일러스트 배경을 남기는 오류 발생.
- **`birefnet-general-lite`**: 3D 피규어 본체와 머리 위 작은 파츠(앙코 등)는 선명히 유지하고 뒤쪽 2D 클리어파일·잡지 배경을 깔끔하게 분리함 → **기본 누끼 모델로 확정**.

---

## 2. Phase 2 PoC: `SearchProvider` Top 3 적중률 검증

대상: `birefnet-general-lite` 누끼 크롭 이미지 / 도메인 가중치(`myfigurecollection.net`, `goodsmile`, `amiami`, `1999.co.jp`, `mandarake` 우선) 적용

### 2-1. 하드 난이도 샘플 (`2.jpg` — 커스텀 2종 포함 6개, 엄격 라인업 기준)
| # | 실제 정답 | `SerpAPI Google Lens` (Top 3) | `Gemini Grounding` (Top 3) |
| :-: | :--- | :--- | :--- |
| #03 | 메구밍 스케일 | **적중** (2위 `CAworks 메구밍 1/7`) | 오답 (캐릭터 적중, 세가 경품으로 오분류) |
| #04 | 일레이나 스케일 *(넨도모자 커스텀)* | 라인업 오답 (캐릭터만 적중) | 라인업 오답 (캐릭터만 적중, 후류 경품 오분류) |
| #06 | 치노 넨도 *(오비츠 바디+유치원복)* | **완전 오답** (Harmonia humming 등) | 본체 오답 (유치원 의상 세트만 맞춤) |
| #07 | 신쿠 넨돌 *(넨도로이드 돌)* | 오답 (일반 넨도·PUP만 반환) | **적중** (1위 `넨도로이드 돌 신쿠`) |
| #08 | 일레이나 넨돌 *(넨도로이드 돌)* | **적중** (1위 `Nendoroid Doll Elaina`) | **적중** (1위 `넨도로이드돌 일레이나`) |
| #09 | 루이즈 넨도 | **적중** (2·3위 `Nendoroid Louise`) | **적중** (2위 `넨도로이드 61 루이즈`) |

- **엄격 적중률**: `SerpAPI` **3/6 (50%)**, `Gemini` **3/6 (50%)**, 합산 **4/6 (67%)** (커스텀 2종 `#04`, `#06` 제외 시 4/4).

### 2-2. 일반 피규어 샘플 (`1.jpg` + `3.jpg` 비커스텀 8개)
| 사진/# | 실제 정답 | `SerpAPI Google Lens` | `Gemini Grounding` |
| :-: | :--- | :--- | :--- |
| 1/#01 | 굿스마 천사경찰 엘 | **1위 적중** (`Angel Police Elle｜GSC`) | **2위 적중** (`GSC 카르네아데스 천사경찰 엘 1/7`) |
| 3/#02 | 플럼 치노·코코아 스케일(코코아) | **3위 적중** (MFC `Hoto Kokoa 1/7`) | **1위 적중** (`PLUM BLOOM 코코아 1/7`) |
| 3/#08 | 샤로 넨도 | **1위 적중** (`Nendoroid Syaro`) | **1위 적중** (`넨도로이드 929 샤로`) |
| 3/#09 | 리제 넨도 | **1위 적중** (`Nendoroid Rize`) | **1위 적중** (`넨도로이드 992 리제`) |
| 3/#11 | 치노 넨도 | **1위 적중** (`Nendoroid Chino`) | **1위 적중** (`넨도로이드 558 치노`) |
| 3/#12 | 코코아 넨도 | **1위 적중** (`Nendoroid Cocoa`) | **1위 적중** (`넨도로이드 No.798 코코아`) |
| 3/#15 | 치야 넨도 | **1위 적중** (`Nendoroid Chiya`) | **1위 적중** (`넨도로이드 973 치야`) |
| 3/#18 | 캡슐 리제 | 오답 (일반 넨도 등으로 오인) | **적중** (`카타즌Fig. 리제` / `오네무탄 리제`) |
| **합계** | **8개** | **7 / 8 (87.5%)** | **8 / 8 (100%, 7건 1위)** |

### 2-3. 커스텀 개체 헤드 재크롭 실험 (`2.jpg #06` 치노 오비츠)
- 전신 검색에서는 양쪽 다 `Nendoroid Chino`를 못 찾았으나, **얼굴·헤드 영역만 재크롭(`fig_06_head.jpg`)해 검색한 결과 `SerpAPI Google Lens` Top 3(3위)에 `Nendoroid Chino` (`goodsmile.info/.../5211`)가 정확히 포착됨**.
- 이 결과를 바탕으로 웹 UI에 **`영역 재지정(드래그 재크롭)`** 기능을 필수 기능으로 구현함.

---

## 3. MVP 웹 앱 E2E 테스트 (`http://127.0.0.1:5173`)

### 3-1. 테스트 시나리오 및 결과
1. **초기 접속**: 상단 상태 배지 `Gemini ON`, `SerpAPI ON`, `Notion OFF` 정상 표시 확인.
2. **업로드 & 탐지 (`samples/1.jpg`, 위치 번호 `1`)**:
   - 정방향 회전 이미지와 바운딩 박스 `#1 (47%)` 렌더링 확인.
   - 인스펙터에서 `원본 크롭` 및 `누끼(BiRefNet)` 이미지 동시 표시 확인.
3. **식별 플러그인 동작 (`Gemini 식별` + `Lens 정밀 재검색`)**:
   - `Gemini 식별`: 1위 `굿스마일 컴퍼니 카르네아데스 천사 경찰 엘 1/7 스케일 피규어` (`엘 · 카르네아데스 · 스케일피규어`) 반환 확인.
   - `Lens 정밀 재검색`: 1위 `Angel Police Elle｜Good Smile Company`, 2위 `AmiAmi Carneades Angel Police...`, 3위 `HobbySearch Angel Police Elle` 반환 확인.
4. **적용 및 확정 저장**:
   - `Angel Police Elle｜Good Smile Company` 적용 후 `구매연도=2025`, `산 가격=250000` 입력 및 저장 (`PATCH /api/items/d73ac16102` HTTP 200).
   - SQLite(`data/figure_db.sqlite`)에 `scene_id=13ddb68454`, `item_id=d73ac16102`, `status_state="confirmed"`, `purchase_price=250000.0`, `shelf_location=1.0`, `reference_url="https://www.goodsmile.com/en/product/36454/Angel+Police+Elle"` 영속화 확인.
5. **대시보드 & 진열장 맵 뷰 검증**:
   - KPI 카드(`확정 컬렉션 수 1 / 전체 1`, `누적 구매액 250,000원`, `등록된 진열장 칸 1칸`, `Notion 내보내기 완료 0건`) 정상 표시.
   - 진열장 맵 뷰 핀 클릭 시 상세 카드 및 `상품 페이지 열기` 링크 표시, 하단 컬렉션 테이블 행 정상 렌더링 확인.
   - 브라우저 콘솔·페이지·네트워크 에러 `0건`.
   - *(Notion Export 실전송은 `.env`에 `NOTION_TOKEN` / `NOTION_DATABASE_ID` 미설정으로 미실행)*

### 3-2. 테스트 중 발견 및 즉시 수정한 이슈
- **`<a class="btn">` 다크모드 텍스트 대비 저하**: `상품 페이지 열기`, `CSV`, `JSON` 링크 버튼이 브라우저 기본 파란색(`:link`)으로 렌더링되던 문제를 `index.css`에 `a.btn { color: var(--text); text-decoration: none; }` 추가로 수정.
- **`위치 번호 (선택)` 입력칸 잘림**: `App.tsx`의 입력 너비를 `115px` → `145px`로 확장해 플레이스홀더 잘림 해소.
- **외부 썸네일 Referrer 정책**: `ItemInspector.tsx` 후보 썸네일 `<img>`에 `referrerPolicy="no-referrer"` 추가.

### 3-3. 향후 개선 포인트 (Next)
1. **후보 병합/유지 개선**: 현재 `Lens 정밀 재검색` 실행 시 기존 `Gemini` 후보(한국어 캐릭터명·작품명·`스케일피규어` 추론값)를 덮어쓰므로, 두 프로바이더의 결과를 병합하거나 SerpAPI 결과의 `종류` 분류 키워드(`Good Smile` + `Angel Police Elle` 등)를 보강하면 수동 수정 횟수를 더 줄일 수 있음.
2. **Notion 실연동 검증**: `.env`에 Notion Integration Token 및 `GOODS LIST` DB ID 입력 후 실제 `Notion 내보내기` 1회 테스트 필요.

---

## 4. 성능 및 누끼(`rembg`) 유무 A/B 벤치마크

### 4-1. Gemini `thinking_level="low"` + 검색 1회 제한 & 6병렬 처리
- `1.jpg` 단건: Search 쿼리 수 `13~22회` → **`2회`**, 사고 토큰 `1,347~2,458` → **`716`**, 총 토큰 `3,479~5,160` → **`2,269`**
- `3.jpg` 6개(`#02, #08, #09, #11, #12, #15`) `ThreadPoolExecutor(max_workers=6)` 일괄 실행: **총 `17.08초`** (넨도 5종 전부 1위 직격)

### 4-2. `rembg` 누끼 유무 속도 및 정확도 비교 (`3.jpg` 22박스 + 배경 오염 상위 4종)
- **처리 시간 (`3.jpg`, 22박스)**:
  - `Grounding DINO` 탐지(모델 로드 포함): `10.46초`
  - **원본 크롭만 저장 (`raw_crop_only`): `0.03초`**
  - **크롭 + `rembg (birefnet-general-lite)`: `79.41초`** (`raw` 대비 약 2,600배 지연)
- **정확도 비교 (`crops_raw` vs 기존 `crops_white`)**:
  - `1_01_elle` (`1.jpg`): `gemini_raw`가 밑판 `CARNEADES` 문맥까지 읽어 `굿스마일 컴퍼니 CARNEADES 천사경찰 엘 1/7 스케일 피규어`를 1위로 정확히 맞힘 (`white`+`low` 대비 오히려 개선), `serpapi_raw`도 `Angel Police Elle｜Good Smile Company` 1위 동일.
  - `2_04_elaina`, `3_08_syaro`, `3_09_rize`: 뒤쪽 2D 포스터·클리어파일 배경이 있는 상태에서도 `raw`가 `white`와 동등하거나 더 깔끔한 Top 3(`Nendoroid Syaro`, `Nendoroid Rize`, `Elaina Scale`)를 반환.
- **최종 구조 반영**: 업로드/재크롭 시 `rembg`를 제거해 **원본 크롭(`0.03초`)을 기본값**으로 전환하고, `rembg`는 UI에서 사용자가 `"누끼 생성 후 검색"`을 선택했을 때만 해당 1건에 대해 지연 실행(On-demand)하도록 최적화함.
