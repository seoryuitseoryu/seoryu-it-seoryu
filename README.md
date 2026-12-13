# 서류it서류 (Seoryu-it-Seoryu) — Vercel 무료 배포 가이드

프린터·PC 없이 휴대폰에서 공공기관 신청서, 계약서, PDF, 한글(HWPX), 워드(DOCX), 이미지 서류를 바로 터치해 작성하고 **PDF 저장 및 실제 첨부파일 이메일 발송**까지 끝내는 모바일 웹 앱(PWA)입니다.

---

## 포함된 파일 구성
```
seoryu-it-seoryu/
├── public/
│   ├── index.html       # 서류it서류 메인 앱 (모바일 최적화, 카톡 탈출, 개인정보 안내 포함)
│   ├── manifest.json    # 휴대폰 홈 화면 앱 설치(PWA) 설정
│   ├── sw.js            # 서비스 워커
│   └── icon.svg         # 서류it서류 브랜드 아이콘
├── api/
│   ├── ai.js            # Gemini API 보안 중계 (AI 도우미 · 문구 자동작성 · 양식 생성)
│   └── send-email.js    # Resend API 실제 첨부파일 이메일 발송
├── package.json         # 의존성 설치 불필요(Zero-dependency) 설정
├── vercel.json          # Vercel 서버리스 설정 및 보안 헤더
└── .env.example         # 환경변수 안내 파일
```

---

## 10분 만에 무료 상용 오픈하는 방법 (초보자 기준)

### 1단계. 무료 API 키 2개 발급받기 (총 3분)

1. **Gemini API 키 (AI 도우미 · AI 작성 · AI 양식 만들기용)**
   - [Google AI Studio (aistudio.google.com/apikey)](https://aistudio.google.com/apikey) 접속 → 구글 로그인
   - **Create API key** 클릭 → 발급된 `AIza...` 키 복사해 두기

2. **Resend API 키 (실제 이메일 첨부 발송용 — 월 3,000건 무료)**
   - [Resend (resend.com)](https://resend.com) 접속 → 무료 회원가입
   - 좌측 **API Keys** → **Create API Key** → Permission을 `Sending access`로 선택 → 발급된 `re_...` 키 복사해 두기

> **참고 (Resend 도메인 인증):**
> 처음에는 `onboarding@resend.dev`로 **Resend에 가입한 본인 이메일**로만 테스트 발송이 가능합니다.
> 불특정 다수(상대방 이메일)에게 자유롭게 보내려면 가비아/클라우드플레어 등에서 구매한 본인 도메인(예: `seoryuit.kr`)을 Resend 좌측 **Domains** 메뉴에 등록(DNS 레코드 3줄 복사)한 뒤, Vercel 환경변수 `RESEND_FROM`을 `서류it서류 <noreply@내도메인.kr>`로 바꿔주면 즉시 모든 이메일로 발송됩니다.

---

### 2단계. GitHub에 코드 올리기 (3분)

1. [GitHub (github.com)](https://github.com) 무료 로그인
2. 우측 상단 `+` → **New repository** 클릭
3. Repository name에 `seoryu-it-seoryu` 입력 후 **Create repository**
4. 생성된 화면에서 **uploading an existing file** 클릭
5. 압축을 푼 `seoryu-it-seoryu` 폴더 **안의 모든 파일과 폴더(`api`, `public`, `package.json`, `vercel.json` 등)**를 통째로 끌어다 놓고 하단 **Commit changes** 클릭

---

### 3단계. Vercel 연결 및 환경변수 입력 (3분)

1. [Vercel (vercel.com)](https://vercel.com) 접속 → **Continue with GitHub**로 무료 로그인
2. **Add New... → Project** 클릭 → 방금 올린 `seoryu-it-seoryu` 옆의 **Import** 클릭
3. **Environment Variables** 섹션을 펼쳐 아래 항목을 하나씩 입력 후 **Add** 클릭:

| Key (이름) | Value (값) |
| :--- | :--- |
| `GEMINI_API_KEY` | 1단계에서 복사한 `AIza...` 키 |
| `RESEND_API_KEY` | 1단계에서 복사한 `re_...` 키 |
| `RESEND_FROM` | `서류it서류 <onboarding@resend.dev>` *(도메인 인증 후 본인 도메인으로 변경)* |
| `DAILY_AI_LIMIT` | `15` *(무료 사용자 1일 AI 횟수 제한)* |
| `DAILY_EMAIL_LIMIT` | `5` *(무료 사용자 1일 이메일 발송 제한)* |

4. 하단 **Deploy** 버튼 클릭 → 약 30초 후 `https://seoryu-it-seoryu.vercel.app` 주소가 완성됩니다!

---

### 4단계. 나만의 도메인 연결 및 휴대폰 테스트 (선택)

- Vercel 프로젝트 → **Settings → Domains**에서 구매한 도메인(예: `seoryuit.kr`)을 연결하면 자동 HTTPS 보안 인증서가 적용됩니다.
- 휴대폰 크롬(안드로이드) 또는 사파리(아이폰)로 접속해 아래 4가지를 테스트하세요:
  1. 서류(PDF 또는 이미지) 업로드
  2. 칸 터치 → 키보드 자동 스크롤 & 글씨 크기 자동 맞춤 입력
  3. `✨ AI 도우미` 질문 & `저장·발송` → PDF 다운로드
  4. `이메일 발송` 탭에서 내 이메일로 실제 첨부파일 수신 확인
- 브라우저 메뉴에서 **"홈 화면에 추가"**를 누르면 일반 앱과 똑같이 아이콘으로 설치됩니다.
