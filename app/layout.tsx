import type { Metadata, Viewport } from "next"
import { Inter } from "next/font/google"
import "./globals.css"
import PwaClient from "@/components/pwa-client"

const inter = Inter({ subsets: ["latin"] })

export const metadata: Metadata = {
  title: "フットサルチーム管理",
  description: "フットサルチームのスケジュール共有・出欠管理アプリ",
  applicationName: "フットサル",
  appleWebApp: {
    capable: true,
    title: "フットサル",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
}

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ja">
      <body className={inter.className}>
        {children}
        <PwaClient />
      </body>
    </html>
  )
}
