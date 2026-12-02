import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'Frame · 商品图 Agent',
  description: '上传一张商品照，创造纯商品展示与人物互动场景。',
  robots: { index: false, follow: false },
  icons: { icon: '/favicon.svg' },
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
