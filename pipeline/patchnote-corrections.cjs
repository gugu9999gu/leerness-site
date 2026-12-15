'use strict';

// Editorial corrections to public copy. Each quote locates supporting text in
// the original version's CHANGELOG; a reviewer reads the actual matching lines.
const edits = {
  '1.34.2': {
    'highlight-2': {
      previous: '**FN-guard 재현**: 실키(' + ['AKIA', 'JQXMP7RZ2KL9WXYZ'].join('') + ' · ghp_… · 고엔트로피 랜덤 · prod-database-secret-… · latestKEY…)는 전부 FLAGGED 유지 확인. 수정 규칙은 함수 끝(실키 prefix·고엔트로피가 이미 return 한 뒤)에만 위치해 실키엔 **도달 불가** → 보안 회귀 0.',
      text: 'AWS 접근 키와 GitHub 토큰 형식을 본뜬 검사 예시가 예외 처리 뒤에도 탐지되는지 확인했습니다.',
      quotes: ['FN-guard 재현'],
    },
  },
  '1.9.260': {
    'highlight-1': {
      previous: 'handoff/agent-mode 에 shell-failures 요약 자동 노출 · MCP leerness_shell_guard 도구 · selftest 케이스 추가',
      text: 'leerness shell-guard로 명령을 실행하기 전에 현재 셸과의 호환성을 6개 규칙으로 점검할 수 있습니다.',
      quotes: ['정적 셸 호환성 린터'],
    },
  },
  '1.9.254': {
    summary: {
      previous: '🔗 사용자 명시 (UR-0019): "leerness 설치 시 leerness CLI가 PATH를 자동으로 등록될 수 있게 구현". (테스트/디버그는 다음 라운드 참고)',
      text: 'npm 전역 실행 경로가 PATH에 빠져 leerness 명령을 찾을 수 없을 때 등록 방법을 안내합니다.',
      quotes: ['PATH 미등록 감지 시'],
    },
    'highlight-1': {
      previous: '실제 --apply 등록 동작 깊은 테스트/디버그 (Windows User PATH 반영 확인, Unix rc source 후 동작)',
      text: 'leerness path-setup은 기본적으로 PATH 상태를 진단합니다. 경로를 등록하려면 --apply를 지정하세요.',
      quotes: ['명시해야 실제 등록'],
    },
    'highlight-2': {
      previous: '신규 셸 세션에서 PATH 반영 검증',
      text: '등록을 적용하면 Windows에서는 사용자 PATH에 npm 전역 실행 경로를 추가하고, Unix에서는 셸 설정 파일에 PATH 설정을 덧붙입니다.',
      quotes: ['User scope (관리자 권한 불요)', '에 export PATH 블록 append'],
    },
  },
  '1.35.13': {
    summary: {
      previous: '사용자 지시 "codex와 협업" 라운드 ③ — e2e 3-tier 분리.',
      text: 'npm run test:core로 자체 검사와 핵심 동작 10개를 함께 실행할 수 있습니다.',
      quotes: ['scripts/e2e-core.js'],
    },
  },
};

function correctedText(version, field, generated) {
  const edit = edits[version]?.[field];
  // An upstream edit or a reordered highlight should be published on its own terms.
  return edit && edit.previous === generated ? edit.text : generated;
}

function supportingQuotes(version, field, rendered) {
  const edit = edits[version]?.[field];
  return edit && edit.text === rendered ? edit.quotes : [];
}

module.exports = { correctedText, supportingQuotes };
