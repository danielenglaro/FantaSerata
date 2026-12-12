import type { Metadata, Viewport } from "next";
import { Figtree, Young_Serif } from "next/font/google";
import "./globals.css";

const sans = Figtree({ subsets: ["latin"], weight: ["400", "600", "800"], variable: "--font-sans" });
const serif = Young_Serif({ subsets: ["latin"], weight: "400", variable: "--font-serif" });

export const metadata: Metadata = {
  title: "Fanta Serata",
  description: "Scommesse a fiches finte su cosa succede a cena.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#7b1330",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it" className={`${sans.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
