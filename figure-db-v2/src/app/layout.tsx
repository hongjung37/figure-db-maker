import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Figure-DB', template: '%s | Figure-DB' },
  description: '내 진열장을 그대로 옮겨 담는 피규어 컬렉션 DB',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

/** 첫 화면이 그려지기 전에 테마를 정해 번쩍임을 막는다 */
const themeScript = `try{var t=localStorage.getItem('theme')}catch(e){}document.documentElement.dataset.theme=t||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
