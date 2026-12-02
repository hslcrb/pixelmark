import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'PIXELMARK · 이미지를 Markdown으로',
  description:
    '이미지를 브라우저에서 읽고, 인식한 부분부터 Markdown으로 변환하세요. 이미지가 기기를 떠나지 않는 오픈소스 문서 작업실.',
  applicationName: 'PIXELMARK',
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: '#15171c',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
