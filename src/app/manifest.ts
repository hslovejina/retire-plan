import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'retire-plan · 연금 & 학자금 통합 관리',
    short_name: '연금플랜',
    description:
      '국민연금 · 신한 DC 퇴직연금 · 미래에셋 개인연금 · 중개형 ISA 통합 관리 대시보드',
    start_url: '/',
    display: 'standalone',
    background_color: '#f4f6f9',
    theme_color: '#1d4ed8',
    lang: 'ko',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'maskable',
      },
    ],
  };
}