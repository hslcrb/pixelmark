# PIXELMARK

**픽셀에서 문서로. 이미지를 놓으면, 읽힌 부분부터 Markdown으로.**

PIXELMARK는 이미지 속 글자와 배치를 읽어 Markdown으로 변환하는 오픈소스 웹앱입니다. Next.js로 정적 파일을 만들고, OCR과 문서 구조 분석은 사용자의 브라우저에서 실행합니다.

[웹앱 열기](https://pixelmark.dlghtp581.workers.dev) · [소스 저장소](https://github.com/hslcrb/pixelmark) · [기여 안내](CONTRIBUTING.md) · [배포 안내](docs/DEPLOYMENT.md) · [라이선스](LICENSE)

> Cloudflare의 main 커밋 자동 배포를 확인했습니다. 브라우저 동작과 OCR 품질의 확인 범위는 [검증 기록](docs/VERIFICATION.md)에, 운영 설정은 [배포 안내](docs/DEPLOYMENT.md)에 기록합니다.

## 무엇을 하나요?

- PNG, JPEG, WebP, BMP 이미지를 파일 선택, 드래그 앤 드롭, 클립보드 붙여넣기로 엽니다.
- 한국어와 영어 문서를 읽습니다. 영어 전용 모드도 선택할 수 있습니다.
- 각 이미지 영역의 OCR이 끝날 때마다 Markdown과 인식 영역 표시를 갱신합니다.
- 위치, 간격, 글자 크기 등 시각적 단서를 비교해 제목, 문단, 목록, 표를 구성합니다.
- 생성된 Markdown을 코드와 미리보기로 확인하고, 직접 편집하거나 복사·다운로드합니다.
- 처리 도중 중지할 수 있고, 이미 인식한 결과는 검토할 수 있습니다.

전체 문서를 먼저 처리한 뒤 타이핑 효과로 보여주는 방식이 아닙니다. 영역별 실제 인식 결과가 준비되면 문서 모델을 다시 계산합니다. 뒤쪽 영역이 추가되면서 앞서 추정한 제목·문단·표 구성이 달라질 수 있습니다.

입력 파일은 최대 **20 MiB**(20 × 1024 × 1024바이트), 디코딩한 이미지 해상도는 **4,800만 픽셀 이하**로 제한합니다. 큰 이미지는 인식 전에 처리 크기를 줄입니다.

## LLM 없이, 실제 OCR로

문자 인식에는 **Tesseract.js의 WebAssembly OCR 엔진**을 사용합니다. 이 인식기는 학습된 신경망과 언어 데이터를 사용하지만, 대규모 언어 모델에 프롬프트를 보내 문장을 생성하는 서비스는 아닙니다. 인식 결과를 Markdown 구조로 바꾸는 부분은 별도의 **결정적 TypeScript 규칙 엔진**입니다.

| 단계 | 처리 |
| --- | --- |
| 이미지 준비 | 브라우저에서 파일을 읽고, 인식용 이미지를 준비합니다. |
| 문자 인식 | Web Worker에서 Tesseract OCR을 실행해 글자, 좌표, 신뢰도를 얻습니다. |
| 구조 분석 | 좌표와 간격을 비교해 제목, 문단, 목록, 표 후보를 계산합니다. |
| 문서 갱신 | 지금까지 읽힌 내용으로 Markdown과 검토 정보를 갱신합니다. |

인식 신뢰도는 OCR 엔진의 점수입니다. 문장이 사실이라는 보증이나 표 구조가 정확하다는 확률이 아닙니다.

## 개인정보와 실행 환경

변환할 이미지를 서버 OCR API나 LLM API로 업로드하지 않습니다. 웹앱의 정적 파일, OCR 실행 파일, 언어 데이터는 사이트에서 내려받고, 실제 이미지 처리는 기기 안에서 진행합니다. 기본 배포는 OCR 실행 파일과 언어 데이터도 같은 출처에서 제공하도록 빌드합니다.

첫 실행에는 OCR 파일과 언어 데이터를 준비하는 시간이 필요합니다. 이후 브라우저 캐시를 활용할 수 있습니다. 네트워크 없이 처음 실행할 수 있다는 뜻은 아닙니다. 호스팅 서비스는 일반적인 웹 요청 메타데이터를 처리할 수 있습니다.

현재 검증 대상은 **최신 데스크톱 Chrome**입니다. 다른 최신 브라우저에서도 동작할 수 있으나, 기기 메모리, WebAssembly, Web Worker, 클립보드 지원에 따라 차이가 있습니다. 클립보드 사용에는 HTTPS 또는 localhost가 필요합니다.

## 로컬 실행

Node.js 22 이상과 npm이 필요합니다. 정확한 의존성 버전은 `package-lock.json`을 사용합니다.

```sh
git clone https://github.com/hslcrb/pixelmark.git
cd pixelmark
npm ci
npm run dev
```

`npm ci`는 고정된 의존성과 OCR 언어 데이터 패키지를 설치하므로 네트워크 연결이 필요합니다. `predev`와 `prebuild`는 설치된 패키지의 OCR 실행 파일과 언어 데이터를 `public/ocr/`에 복사합니다. 이 준비 스크립트가 별도 CDN에서 파일을 내려받지는 않습니다. 웹앱을 처음 열 때 브라우저는 배포된 사이트에서 필요한 OCR 파일을 내려받습니다.

```sh
npm run check
npm run build
npm run preview
```

`check`는 TypeScript 검사와 엔진·브라우저 어댑터 관련 테스트를 실행합니다. `build`는 Next.js 정적 결과물을 `out/`에 생성합니다. 서버 런타임, API 키, 데이터베이스는 필요하지 않습니다.

## 프로젝트 구조

| 경로 | 역할 |
| --- | --- |
| `app/` | Next.js 정적 페이지, 메타데이터, 스타일 |
| `components/` | 업로드, 원본 보기, 코드 편집, 미리보기, 처리 상태 UI |
| `hooks/use-pixelmark.ts` | 브라우저 작업의 수명주기와 화면 상태 |
| `lib/` | 이미지 준비와 OCR 실행을 연결하는 브라우저 코드 |
| `packages/engine/src/` | 브라우저와 UI에 의존하지 않는 TypeScript 구조 분석 엔진 |
| `packages/engine/test/` | 구조 추정과 직렬화의 회귀 테스트 |
| `scripts/prepare-ocr.mjs` | 배포할 OCR 정적 리소스 준비 |
| `docs/DEPLOYMENT.md` | Cloudflare 배포와 main 브랜치 연동 |

### 엔진을 따로 사용하기

```ts
import { analyzeDocument, type OCRLine } from './packages/engine/src/index';

const lines: OCRLine[] = [
  {
    id: 'line-1',
    text: '회의 기록',
    bbox: { x0: 40, y0: 40, x1: 240, y1: 82 },
    confidence: 96,
  },
  {
    id: 'line-2',
    text: '다음 주 작업을 정리합니다.',
    bbox: { x0: 40, y0: 110, x1: 400, y1: 134 },
    confidence: 92,
  },
];

const document = analyzeDocument(lines, { width: 800, height: 600 });
console.log(document.markdown);
console.log(document.issues);
```

입력 좌표는 모두 같은 이미지 좌표계를 사용해야 합니다. OCR은 교체 가능한 어댑터이고, 구조 엔진은 OCR 라이브러리를 직접 불러오지 않습니다. 패키지는 현재 저장소 내부 모듈이며 npm에 게시된 패키지가 아닙니다.

## 현재 한계

- OCR은 오탈자나 누락을 만들 수 있습니다. 특히 작은 글자, 흐림, 기울어진 사진, 장식 글꼴, 손글씨, 복잡한 배경에서 결과를 확인해야 합니다.
- 제목과 표는 시각적 배치에서 추정합니다. 복잡한 다단 문서, 병합 셀, 셀 안의 여러 줄, 도형과 수식은 원본 그대로 복원하지 못할 수 있습니다.
- Markdown 표에는 머리글이 필요하므로 첫 관측 행을 머리글로 사용하는 경우가 있으며, 엔진이 이를 검토 항목으로 남깁니다.
- 색상, 정확한 글꼴, 픽셀 단위 배치, 굵기와 같은 모든 디자인 요소를 보존하는 도구는 아닙니다.
- 첫 실행 준비 시간과 이미지 처리 시간은 기기·문서·캐시 상태에 따라 달라집니다.
- 현재 입력은 이미지입니다. PDF 파일을 직접 받는 기능은 포함하지 않습니다.

## 배포와 기여

프로젝트의 운영 방식은 **main 커밋 → Cloudflare 자체 빌드 → 정적 배포**입니다. GitHub Actions는 사용하지 않습니다. 유지보수 작업의 원격 커밋은 GitHub REST API를 우선합니다. 자세한 설정과 실제 연결 상태는 [배포 안내](docs/DEPLOYMENT.md)를 참고하세요.

구조 분석 개선을 제안할 때는 재현 가능한 이미지나 OCR 좌표 fixture, 기대한 Markdown, 현재 결과를 함께 제공해 주세요. 공개 fixture에는 개인정보와 재배포할 수 없는 이미지를 넣지 마세요.

## 디자인과 라이선스

21st.dev의 이미지 드롭존, AI Text Loading, AI Code Editor를 조사해 업로드·상태 전환·코드 보기 경험을 설계했습니다. AI Text Loading의 MIT 구성 패턴은 실제 엔진 상태에 맞춰 적용했고, 다른 두 컴포넌트는 디자인 참고로만 사용했습니다. 상세 출처와 의존성 고지는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 있습니다.

PIXELMARK 자체 코드는 [MIT License](LICENSE)로 제공됩니다. 포함된 타사 구성 요소와 OCR 데이터는 각각의 라이선스를 따릅니다.

## 기술 자료

- [Next.js static exports](https://nextjs.org/docs/app/guides/static-exports)
- [Tesseract.js API](https://github.com/naptha/tesseract.js/blob/master/docs/api.md)
- [Tesseract.js local installation](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md)
- [Cloudflare static assets](https://developers.cloudflare.com/workers/static-assets/)
- [Cloudflare CLI static deployment](https://developers.cloudflare.com/cf/projects/)
