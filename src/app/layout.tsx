import type { Metadata } from "next";
import { Suspense } from "react";
import { Fraunces, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/header";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Wordmark only.
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], weight: "600" });

export const metadata: Metadata = {
  title: "Job Command Center",
  description: "Personal job-application tracker",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${geistMono.variable} ${fraunces.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <Suspense fallback={<div className="h-[65px] border-b border-line bg-surface" />}>
          <Header />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
