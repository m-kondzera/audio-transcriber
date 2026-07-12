import type { Metadata } from "next";
import localFont from "next/font/local";
import { Providers } from "@/components/providers";
import "./globals.css";

// Vendored latin subsets (fonts/README.md) so the build needs no network
// access — next/font/google fetches from Google at build time.
const geistSans = localFont({
  src: "../fonts/geist-latin-var.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
});

const geistMono = localFont({
  src: "../fonts/geist-mono-latin-var.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
});

const instrumentSerif = localFont({
  src: "../fonts/instrument-serif-latin.woff2",
  variable: "--font-instrument-serif",
  weight: "400",
  style: "normal",
});

const instrumentSerifItalic = localFont({
  src: "../fonts/instrument-serif-latin-italic.woff2",
  variable: "--font-instrument-serif-italic",
  weight: "400",
  style: "italic",
});

export const metadata: Metadata = {
  title: "Scribe — Audio Transcription",
  description: "Transcribe, translate, and edit audio locally with Whisper.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable} ${instrumentSerifItalic.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{window.addEventListener('unhandledrejection',function(e){var r=e.reason;if(r&&(r.name==='AbortError'||(r instanceof DOMException&&r.code===20))){e.preventDefault();if(typeof e.stopImmediatePropagation==='function')e.stopImmediatePropagation();}},true);}catch(_){}try{var t=document.cookie.match(/(?:^|;\\s*)scribe_theme=(\\w+)/);var v=t?t[1]:'system';var isLight=v==='light'||(v==='system'&&window.matchMedia('(prefers-color-scheme: light)').matches);if(isLight)document.documentElement.classList.add('light');}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
