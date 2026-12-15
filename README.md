# leerness-site

**leerness.com** — leerness 소개·패치노트·안정화버전 사이트(Astro → Cloudflare Pages) +
버전/중요업데이트별 **HyperFrames 숏츠 자동생성 → YouTube 자동배포** 파이프라인.

> ⚠️ leerness npm 패키지(`../leerness-pkg`)의 **0 의존성 불변식**을 보호하기 위해 분리된 별도 워크스페이스.
> 변경 이력과 수치를 같은 공개 패키지에서 가져옵니다. 배포 워크플로는 쓰기 권한과 배포 자격 증명이 없는 별도 작업에서 npm 패키지를 한 번 받아 도구 목록을 읽고 자체 검사를 실행합니다.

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

## 확정 설계 (2026-06-07)
- **렌더**: GitHub Actions (HyperFrames + FFmpeg, release 트리거 자동화)
- **트리거**: 중요 업데이트 큐레이션 (데이터무결성/보안/신기능/호환성 = important)
- **언어**: 한국어 + 영어 (양 언어 렌더·업로드)
- **사이트**: Astro → Cloudflare Pages

## 로컬 사용

Node.js 22 이상이 필요합니다(Wrangler 4 및 HyperFrames 기준).

공개 패키지를 풀어 둔 폴더를 `LEERNESS_RELEASE_DIR`로 지정하거나 이 저장소의 `.release-source/`에 준비하세요. 예를 들어 빈 임시 폴더에서 `npm pack leerness@2.1.1 --ignore-scripts`와 `tar -xzf leerness-2.1.1.tgz`를 실행한 뒤 생성된 `package/`의 절대 경로를 지정합니다. 수치 생성 시 이 경로의 코드가 실행되므로 출처가 확인된 공개본을 사용합니다.

최신 변경 이력과 패키지 버전이 다르거나 필수 수치가 빠지면 빌드를 중지합니다. 자체 검사 수는 실행을 완료해 확인했을 때만 표시합니다. 변경 기록 수에는 과거 미발행 기록도 포함됩니다.

```bash
npm install
npm run parse           # 공개 패키지의 CHANGELOG → releases.json
npm run curate          # → video-queue.json
npm run site:dev        # Astro 로컬 미리보기
npm run site:build      # 수치 파생·주장 검증 + dist/ 정적 빌드
npm run auth:youtube    # refresh token 1회 발급 → .env 에 추가
npm run video:render -- --limit 4
npm run video:verify -- --limit 4
npm run upload -- --limit 4
```

## 필요 자격증명 (.env — 루트 ../.env 우선 로드, .gitignore 보호)
| 키 | 상태 | 비고 |
|---|---|---|
| `CLOUDFLARE_API_KEY` | ✅ 보유 | scoped 토큰. 권한에 **Pages:Edit** 필요 |
| `CLOUDFLARE_ACCOUNT_ID` | ❌ 필요 | 대시보드 우측 Account ID |
| `YOUTUBE_CLIENT_ID/SECRET` | ✅ 보유 | GCP OAuth2 |
| `YOUTUBE_REFRESH_TOKEN` | ❌ 필요 | `npm run auth:youtube` 로 1회 발급 |
| `PROJECT_ID` | ✅ 보유 | GCP 프로젝트 |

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
`.github/workflows/release-pipeline.yml` — `workflow_dispatch` 또는 leerness 릴리스 `repository_dispatch`.
GitHub Secrets 등록 필요: `CLOUDFLARE_API_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `YOUTUBE_CLIENT_ID/SECRET/REFRESH_TOKEN`.
흐름: CHANGELOG fetch → 파싱 → 큐레이션 → Astro 빌드 → Pages 배포·검증 → HyperFrames 렌더(한/영) → 영상 검증 → YouTube 업로드 → published.json 커밋백.

## 검증 현황
- ✅ parse-changelog: CHANGELOG에서 릴리스·카테고리·important 분류 파생
- ✅ curate: important 미게시 한/영 큐 생성
- ✅ check-claims: 사이트 소스의 손으로 적힌 수치 주장 차단
- ✅ Astro build: 홈·기능 안내·전체 패치노트 정적 생성
- ⏸ HyperFrames render / YouTube upload: 저장소 변수 `LEERNESS_VIDEO_ENABLED=true`일 때만 실행

## 영어 자막 (다음 단계)
CHANGELOG 제목/요약은 한국어 — EN 영상은 번역 단계 필요. `curate.cjs` 에 LLM 번역 훅 추가 예정
(현재 EN 영상은 카테고리/버전 등 영어 라벨 + 한국어 본문, 추후 완전 번역).

## 보안
- 모든 자격증명 `.env`(.gitignore) — 하드코딩 금지. CI 는 GitHub Secrets.
- `published.json` 만 추적(게시 원장), 렌더 mp4·video-queue 는 무시.
- leerness-pkg 0-deps 불변 — 사이트·영상 의존성은 이 워크스페이스에만.
