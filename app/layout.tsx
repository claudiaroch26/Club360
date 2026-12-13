import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Nav } from "@/components/nav";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "CLUB360 | Madrid Tigers", template: "%s | CLUB360" },
  description: "One Club. One Fan. One Experience. Fan CRM for the fictional football club Madrid Tigers.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Nav />
        <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</div>
        <footer className="border-t border-white/10 px-6 py-4 text-center text-xs text-steel">
          CLUB360 · Madrid Tigers · All data is fictional and synthetic
        </footer>
      </body>
    </html>
  );
}
