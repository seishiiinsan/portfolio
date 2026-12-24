import type { Metadata, Viewport } from "next";
import { Dela_Gothic_One, Zen_Kaku_Gothic_New } from "next/font/google";
import { modeScript } from "@/lib/mode";
import { seasonScript } from "@/lib/season";
import "./globals.css";

const display = Dela_Gothic_One({ weight: "400", subsets: ["latin", "latin-ext"], variable: "--display", display: "swap" });
const text = Zen_Kaku_Gothic_New({ weight: ["500", "700"], subsets: ["latin", "latin-ext"], variable: "--text", display: "swap" });

export const metadata: Metadata = {
  title: "Gabin Hallosserie · Développeur web et formateur en IA",
  description:
    "De l'idée au produit, je construis des solutions qui ont du sens. Développeur web / logiciel et formateur en IA à Castres.",
  metadataBase: new URL("https://gabin-hallosserie.com"),
  openGraph: { images: ["/world/poster.webp"] },
};

export const viewport: Viewport = { themeColor: "#15131f" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${display.variable} ${text.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: modeScript + ";" + seasonScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
