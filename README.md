# leerness-site

**leerness.com**은 Leerness 소개, 설치 가이드, 프로젝트 지도 예시와 버전별 패치노트를 제공하는 정적 사이트입니다. Astro로 빌드하고 Cloudflare Pages에 배포합니다. 사이트의 변경 사항은 [변경 이력](./CHANGELOG.md)에 기록합니다.

사이트와 영상 의존성은 이 저장소에서만 관리합니다. 배포 워크플로는 공개 npm 패키지 하나에서 변경 이력과 도구 목록을 읽고 자체 검사를 실행합니다. 이 측정 작업은 저장소 쓰기 권한과 운영 배포 자격증명 없이 실행합니다.

## 화면과 자료

- 홈에서 설치 명령을 복사하거나 작업 등록, 설계 결정, 인계 예시를 전환할 수 있습니다. 클립보드에 접근할 수 없을 때는 명령을 선택해 직접 복사할 수 있습니다.
- `/how-it-works#start`에서 설치와 초기화를 시작합니다. 예시의 작업 번호는 실제로 발급된 값으로 바꿔 쓰세요.
- `/graph-demo.html`은 가상의 프로젝트 기록으로 연결 관계를 보여 줍니다. 키보드로 항목을 선택하거나 목록에서 같은 내용을 읽을 수 있습니다. PNG는 현재 보이는 범위를 저장합니다.
- `/changelog`는 공개 패키지의 변경 이력에 있는 미발행 기록도 포함합니다. 버전 번호 전체로 검색하면 일치하는 버전만 보여 줍니다. 제목 검색, 유형 필터와 현재 페이지는 주소에 남습니다. 스크립트를 끄면 한 목록에 전체 기록이 표시됩니다.
- 버전별 상세 화면은 같은 공개 태그의 CHANGELOG에서 해당 제목이 있는 줄을 가리킵니다. 요약이 없는 기록은 원문으로 안내합니다. 검수할 내용이 부족하면 기존 배포 전 검수는 계속 보류합니다.
- 삽화와 글꼴을 로컬 파일로 제공합니다. Plus Jakarta Sans와 Pretendard를 바탕으로 글자를 추린 Trail KR은 [글꼴 라이선스](public/fonts/)를, 도구 아이콘은 [LobeHub 라이선스](public/media/LICENSE-LobeHub.txt)를 따릅니다.


## 구조
```
leerness-site/
  pipeline/
    parse-changelog.cjs   # CHANGELOG.md → data/releases.json (0-dep)
    curate.cjs            # important 미게시 선별 → data/video-queue.json
    auth-youtube.cjs      # YouTube refresh token 1회 발급 헬퍼 (0-dep)
    render-shorts-hf.cjs  # video-queue → HyperFrames 렌더 → video/out/*.mp4
    verify-video.cjs      # 업로드 전 영상·오디오 품질 검증
    verify-deploy.cjs     # production 최신 버전 노출 검증
    upload-youtube.cjs    # rendered → YouTube Shorts 업로드 → data/published.json (0-dep)
  src/                    # Astro 사이트 (홈/소개/패치노트/버전상세)
  data/                   # releases/video-queue/rendered/published(.json)
  .github/workflows/      # release-pipeline.yml (CI 자동화)
```

## 영상 파이프라인의 초기 설계 (2026-06-07)

영상 제작과 업로드는 기본 중지 상태입니다. 아래 내용은 선택 기능의 설계입니다.

- **렌더**: GitHub Actions (HyperFrames + FFmpeg, release 트리거 자동화)
- **트리거**: 중요 업데이트 큐레이션 (데이터무결성/보안/신기능/호환성 = important)
- **언어**: 한국어 + 영어 (양 언어 렌더·업로드)
- **사이트**: Astro → Cloudflare Pages

## 로컬 사용

Node.js 22 이상이 필요합니다(Wrangler 4 및 HyperFrames 기준).

공개 패키지를 풀어 둔 폴더를 `LEERNESS_RELEASE_DIR`로 지정하거나 이 저장소의 `.release-source/`에 준비하세요. 예를 들어 빈 임시 폴더에서 `npm pack leerness@2.1.1 --ignore-scripts`와 `tar -xzf leerness-2.1.1.tgz`를 실행한 뒤 생성된 `package/`의 절대 경로를 지정합니다. 수치 생성 시 이 경로의 코드가 실행되므로 출처가 확인된 공개본을 사용합니다.

최신 변경 이력과 패키지 버전이 다르거나 필수 수치가 빠지면 빌드를 중지합니다. 자체 검사 수는 실행을 완료해 확인했을 때만 표시합니다. 변경 기록 수에는 과거 미발행 기록도 포함됩니다.

```bash
npm ci
npm run site:build      # 변경 이력 파싱, 패키지 수치 확인, 정적 페이지 생성
npm run test:facts
npm run test:patchnote
npm run test:pages      # 빌드한 사이트의 링크와 버전별 원문 위치, 검수 대상 필드 대조
npm run site:dev        # Astro 로컬 미리보기
```

브라우저 회귀 검사는 이미 설치한 Playwright와 Chromium으로 실행합니다. `playwright`를 이 저장소 밖에 설치했다면 `LEERNESS_TEST_PLAYWRIGHT`에 해당 모듈의 절대 경로를 지정하세요. 별도의 브라우저 실행 파일을 쓰는 경우 `LEERNESS_TEST_BROWSER`도 지정할 수 있습니다. 빌드 후 `npm run test:browser`로 데스크톱과 모바일 화면 전환을 확인합니다. 검사에 쓰는 요청은 로컬 파일에서 처리합니다.

사이트를 검토할 때는 별도의 운영 자격증명이 필요 없습니다. 화면 너비를 바꿀 때 지도 요소가 잘리지 않는지, 숨겨진 작업의 번호로 검색했을 때 다른 항목을 잘못 선택하지 않는지 확인하세요. 같은 명령을 키보드로 복사하고 메뉴를 Esc로 닫는 동작도 확인합니다.

영상 작업을 별도로 재개할 때만 다음 명령을 사용합니다. 업로드는 외부에 콘텐츠를 게시합니다.

```bash
npm run curate          # → video-queue.json
npm run auth:youtube    # refresh token 1회 발급 → .env 에 추가
npm run video:render -- --limit 4
npm run video:verify -- --limit 4
npm run upload -- --limit 4
```

## 배포 및 선택 연동 설정

| 용도 | 필요한 설정 |
|---|---|
| Pages | GitHub Actions에서 `CLOUDFLARE_ACCOUNT_ID`와 Pages 편집 권한을 가진 `CLOUDFLARE_API_KEY`를 사용합니다. 작업에서 후자를 `CLOUDFLARE_API_TOKEN`에 연결합니다. |
| 선택한 영상 업로드 | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN`이 필요합니다. |
| YouTube 초기 설정 | GCP 프로젝트에서 YouTube Data API v3와 OAuth를 설정합니다. |

### YouTube refresh token 발급 (1회)
1. GCP 콘솔(PROJECT_ID): YouTube Data API v3 활성화 + OAuth 동의화면에 본인 test user 등록.
2. OAuth 클라이언트 redirect URI 에 `http://localhost:53682` 추가.
3. `npm run auth:youtube` → 브라우저 동의 → 출력된 `YOUTUBE_REFRESH_TOKEN=...` 를 `.env` 에 추가.

### Cloudflare Pages 배포
1. `.env` 에 `CLOUDFLARE_ACCOUNT_ID` 추가 + 토큰 권한 Pages:Edit 확인.
2. `npm run site:build && npm run site:deploy`.
3. leerness.com 커스텀 도메인: Cloudflare 네임서버 연결 후 Pages 프로젝트에 도메인 추가.

### 공개 패치노트 배포 전 선택 검수 (사이트 0.1.1)

내부 작업 기록에서 공개 패치노트를 만들었다면 배포할 버전 하나를 선택해 검수할 수 있습니다. 담당자 PC에 `ui scan`을 지원하는 Leerness CLI와 로그인된 Codex CLI가 필요합니다. 아래 예의 `CHANGELOG.source.md`는 수치 측정에 쓴 공개 npm 패키지의 CHANGELOG입니다. 원문과 빌드 입력에 같은 사본을 사용하세요.

```sh
npm run parse -- --changelog ./CHANGELOG.source.md
npm exec -- astro build
npm run --silent patchnote:review -- --version 1.9.260 --changelog ./CHANGELOG.source.md
```

기존 `leerness ui scan`이 빌드된 버전 상세 페이지의 문구를 검사합니다. 이어 새 읽기 전용 Codex 6 Astra xhigh 세션이 같은 문구, 원문 소제목 및 관련 후속 릴리스 발췌를 읽습니다. 출력 JSON의 `source`, `scanner`, `independent.findings`에서 지적과 근거를 확인하세요. 예를 들어 v1.9.260의 MCP 도구는 ‘후속 후보’ 아래에 있고 v1.9.261의 ‘구현’에서 확인됩니다. 같은 문장에 언급된 다른 작업은 각각 근거가 필요합니다.

문구를 수정했다면 다시 빌드하고 검수하세요. 담당자가 결과를 확인하고 게시하기로 했을 때 출력의 `receipt`를 **leerness.com pipeline → Run workflow → patchnote_review**에 붙여 넣습니다. 로컬 배포는 같은 값을 환경변수 `PATCHNOTE_REVIEW`로 전달하면 `npm run site:deploy` 직전에 대조합니다. 로컬에서 입력 일치만 확인하는 명령은 `node pipeline/review-patchnote.cjs verify --changelog ./CHANGELOG.source.md`입니다. 로컬 배포 원문의 경로는 `PATCHNOTE_CHANGELOG`로 지정할 수 있습니다.

확인 값은 담당자가 선택한 버전, 빌드된 문구, 공개 CHANGELOG 스냅샷과 검수 근거를 묶습니다. 이 중 하나가 바뀌면 선택한 배포는 중단됩니다. Actions가 확인하는 것은 담당자가 제출한 값과 현재 입력의 일치이며, 실제 독립 세션의 ID와 판단 근거는 로컬 검수 결과에서 확인할 수 있습니다. 입력을 비워 두면 기존 배포가 진행됩니다. 정기 배포와 릴리스 이벤트는 기존 절차를 따릅니다.

사이트 0.1.2에서 v1.9.260의 셸 점검 CLI, v1.9.254의 PATH 등록, v1.35.13의 핵심 테스트에 관한 공개 문구 5건을 정정했습니다. 재빌드 시 해당 버전·필드에 같은 옛 문구가 있을 때 정정문이 적용됩니다. 정정문에 연결한 인용구는 검수 시 공개 CHANGELOG에서 다시 찾아 소제목과 행 번호를 표시합니다.

## CI 자동화 (GitHub Actions)
`.github/workflows/release-pipeline.yml`은 매일 한국 시간 오전 3시, 수동 실행, `leerness-release` 이벤트에 실행됩니다. 공개 패키지에서 측정한 자료를 전달받아 빌드하고 Pages에 배포한 뒤 운영 페이지에 버전이 표시되는지 확인합니다. 영상 단계는 `LEERNESS_VIDEO_ENABLED` 설정을 따릅니다.

## 검증 현황
- parse-changelog: CHANGELOG에서 릴리스·카테고리·important 분류 파생
- curate: important 미게시 한/영 큐 생성
- check-claims: 사이트 소스의 손으로 적힌 수치 주장 차단
- Astro build: 홈·기능 안내·전체 패치노트 정적 생성
- HyperFrames render / YouTube upload: 저장소 변수 `LEERNESS_VIDEO_ENABLED=true`일 때만 실행

## 영어 자막 (다음 단계)
CHANGELOG 제목/요약은 한국어 — EN 영상은 번역 단계 필요. `curate.cjs` 에 LLM 번역 훅 추가 예정
(현재 EN 영상은 카테고리/버전 등 영어 라벨 + 한국어 본문, 추후 완전 번역).

## 보안
- 모든 자격증명 `.env`(.gitignore) — 하드코딩 금지. CI 는 GitHub Secrets.
- 공개용 자료와 게시 원장은 추적합니다. 렌더링된 MP4와 영상 대기열은 추적하지 않습니다.
- leerness-pkg 0-deps 불변 — 사이트·영상 의존성은 이 워크스페이스에만.
