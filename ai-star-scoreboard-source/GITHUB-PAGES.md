# GitHub Pages 배포

실행 주소: https://ycyoon.github.io/ai-star-scoreboard/

`github-pages/`는 React/Vite 기반 정적 프런트엔드입니다. GitHub Pages는
서버 코드를 실행하지 않으므로 로그인, 가입 승인, 공동 데이터 저장,
감사 이력은 Supabase Auth와 PostgreSQL이 담당합니다.

전체 백엔드 구조와 RLS 정책은 `supabase/schema.sql`에 포함되어 있습니다.
운영 데이터와 비밀키는 공개 저장소에 포함되지 않습니다.

```bash
npm ci
npm run build:github-pages
```

빌드 결과는 `dist-github/`에 생성됩니다. 이 결과물을 저장소의
`gh-pages` 브랜치의 `ai-star-scoreboard/` 경로에 게시합니다.
다른 홈페이지 파일은 유지하고 이 디렉터리만 교체합니다. 전체 소스는 `main` 브랜치의
`ai-star-scoreboard-source/` 경로에 함께 게시합니다.

Supabase Auth에는 아래 주소를 Site URL 및 허용 Redirect URL로 등록합니다.

```text
https://ycyoon.github.io/ai-star-scoreboard/
```

## 논문 공유와 인용 기록

`/ai-star-scoreboard/papers.html` 독립 페이지에서 제목, 학회·저널명, 저자, 참여 교수, 연도, 키워드, 초록,
BibTeX와 인용 기록을 관리합니다. 홈 메뉴에서 페이지를 이동하며 기존 `#papers` 링크도 새 페이지로 이동합니다. 성과 집계와 독립된 공유 목록입니다.
기존 성과의 논문을 선택해 가져와도 실적은 중복 집계되지 않습니다.

기존 `supabase/schema.sql` 적용 후 `supabase/migrations/`의 SQL을 순서대로
적용합니다. 논문·인용은 승인 사용자에게만 공개되며 등록자와 관리자만
수정·삭제할 수 있습니다. 삭제는 목록에서 제외하는 방식이고 변경 이력은
`paper_activity`에 보존됩니다. 새 테이블의 Data API GRANT도 포함되어 있습니다.

자동 추출은 `supabase/functions/paper-metadata/` Edge Function을 사용합니다.
DOI(Crossref), arXiv, ACL Anthology, OpenReview 및 일부 출판사 메타데이터를
지원합니다. 제공처 제한이나 누락으로 추출하지 못한 정보는 직접 입력합니다.
키워드는 제공처가 제공한 키워드·분류이고, BibTeX는 제공처 또는 메타데이터로
생성되므로 저장 전 확인해야 합니다. 인용 기록은 사용자가 직접 기록하며
외부 인용 횟수를 자동 수집하는 기능이 아닙니다.

```bash
supabase functions deploy paper-metadata --project-ref agyvgwtsbsfqychbdekj
node --experimental-strip-types --test tests/paper-metadata.test.mjs
```

이 프로젝트의 ES256 토큰과 호환되도록 함수의 gateway `verify_jwt`는 false로
설정합니다. 함수 본문은 Supabase Auth `/user`로 토큰을 검증한 뒤 동일한
토큰으로 가입 승인 상태를 검사합니다. 인증 없는 메타데이터 조회는 허용하지
않습니다. 출판사 요청은 고정된 HTTPS 호스트만 허용하고 리디렉션을 차단합니다.

전체 데이터 엑셀 내려받기는 논문·인용·변경 이력을 별도 시트로 저장합니다.
검색 조건과 무관하게 페이지를 나누어 모두 조회하며 삭제 기록도 포함합니다.
엑셀 생성 코드는 클릭할 때만 로드됩니다. 아래 테스트는 1,001편의 데이터와
삭제 기록, 한글, 여러 줄 BibTeX, 긴 변경 이력의 보존을 검사합니다.

```bash
node --experimental-strip-types --test tests/paper-workbook.test.mjs
```

## 성과 증빙 파일

성과 등록·수정에서 PDF/JPG/PNG를 파일당 20MB, 성과당 10개까지 첨부합니다.
`performance_evidence_attachments` 마이그레이션을 먼저 적용한 뒤 프런트엔드를 배포합니다.
파일은 공개 GitHub 저장소가 아닌 Supabase의 비공개 `performance-evidence` 버킷에 저장됩니다.
승인된 사용자만 활성 성과의 첨부를 조회·추가·내려받기·삭제할 수 있습니다.
기존 성과와 동일한 공동 편집 권한을 사용하며 파일명·첨부자·시각과 감사 이력을 남깁니다.
첨부 삭제는 즉시 반영되는 소프트 삭제입니다. 원본과 이력은 보존하고 다운로드는 차단합니다.
업로드 실패 시 성과 정보와 성공한 파일은 유지하고, 실패한 파일만 재시도합니다.
파일 선택 즉시 전송하며 파일별 실제 전송률, 서버 저장 확인, 완료/실패 상태를 표시합니다.
새 성과는 필수 항목을 입력한 뒤 첫 파일 선택 시 자동 등록합니다. 기존 성과의 첨부는
내용 저장과 별도로 즉시 반영되며 ‘수정 내용 저장’은 성과 텍스트만 저장합니다.
재시도는 같은 첨부 UUID를 사용하고 응답이 유실된 경우 기존 파일·첨부 정보를 확인합니다.
허용 확장자·크기는 프런트엔드와 서버에서 확인하며 파일 내용 서명은 클라이언트에서 검사합니다.
클라이언트 서명 검사는 악성코드 검사를 대체하지 않습니다. 저장 공간은 Supabase 사용량에 포함됩니다.

‘CSV + 첨부파일 ZIP’은 현재 조회 조건의 성과와 비공개 첨부를 묶습니다. 파일명은
`작성자_제목앞15자.ext`이며 금지 문자 제거 및 중복 번호 처리를 적용합니다.
ZIP의 `첨부파일목록.csv`에서 전체 제목, 원본 파일명, 첨부자를 확인할 수 있습니다.
삭제된 첨부는 제외하고 파일 다운로드 실패·크기 불일치는 전체 내보내기를 중단해
누락된 ZIP을 전달하지 않습니다. 브라우저 메모리 보호를 위해 250MB 초과 시 범위 분할을 안내합니다.

검증: `node --experimental-strip-types --test tests/attachment-rules.test.mjs tests/evidence-upload.test.mjs tests/evidence-archive.test.mjs`
