import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "设备报价助手",
  description: "餐饮设备布局、询价与报价",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
