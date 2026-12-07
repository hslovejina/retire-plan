import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const viewport: Viewport = {
  themeColor: '#1d4ed8',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'retire-plan | 만 65세 월 300만 원 연금 & 학자금 통합 관리',
  description:
    '국민연금, 신한은행 DC 퇴직연금, 미래에셋 개인연금, 중개형 ISA, 배우자 사학연금 통합 관리 시스템',
  icons: {
    icon: '/icon.svg',
  },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#f4f6f9] text-slate-900">
        {children}
      </body>
    </html>
  );
}