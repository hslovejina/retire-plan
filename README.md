# retire-plan

국민연금 · DC형 퇴직연금 · 개인연금(연금저축1·IRP) · 비상금/학자금(중개형 ISA·연금저축2) · 배우자 연금(사학연금·교직원공제회)을 통합 관리하는 개인 노후 재무 대시보드입니다.

## 주요 기능

- **1. 총연금:** 6대 계좌 자산 통합 집계, 3층 연금 + 부부 합산 시뮬레이터, 전 계좌 실시간 시세 일괄 갱신, CSV 백업
- **2. 국민연금:** 월별 납입(50:50)·추납 실적 원장, 연기연금(최대 3년) 비교
- **3. 퇴직연금(DC):** 네이버증권 실시간 시세 연동 포트폴리오, 70% 위험자산 한도 점검, 퇴직소득세 감면·분할수령 시뮬레이터
- **4. 개인연금:** 연금저축1·개인형 IRP 통합 원장, 당해연도 세액공제 한도 트래커, 배당전환 수급 시뮬레이터
- **5. 비상금:** 중개형 ISA 생애주기(만기 연장·신규 개설·원장 자동 전환), 연금저축2 학자금 무세금 인출 시뮬레이터
- **6. 로드맵:** 8단계 마스터 실행 체크리스트 및 실적 기록
- **7. 배우자:** 사학연금·교직원공제회 30년 분할급여 및 월별 구좌 증설 원장
- **정책 자동 감지:** 매월 1일 Vercel Cron 및 수동 점검으로 연금·세법 개정안 감지 및 원클릭 승인/롤백

## 기술 스택

- Next.js 16 (App Router / Server Actions) · React 19 · TypeScript · Tailwind CSS 4
- Neon PostgreSQL (`@neondatabase/serverless`) · Vercel

## 필수 환경변수 (`.env.local` / Vercel)

- `DATABASE_URL`: Neon PostgreSQL 연결 문자열
- `APP_PIN_CODE`: 6자리 접속 보안 PIN (프로덕션 필수)
- `AUTH_SESSION_SECRET`: PIN 세션 쿠키 서명 키
- `GEMINI_API_KEY`: 정책 자동 감지 분석용 API 키
- `CRON_SECRET`: `/api/cron/check-policy` 호출 인증 토큰

## 실행 및 빌드

```bash
npm run dev
npm run lint
npm run build
```