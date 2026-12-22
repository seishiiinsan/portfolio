import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gabin Hallosserie · Développeur web et formateur en IA",
  description:
    "De l'idée au produit, je construis des solutions qui ont du sens. Développeur web / logiciel et formateur en IA à Castres.",
  metadataBase: new URL("https://gabin-hallosserie.com"),
};

const themeScript = `try{var t=localStorage.getItem('theme');if(t)document.documentElement.dataset.theme=t;else if(matchMedia('(prefers-color-scheme: dark)').matches)document.documentElement.dataset.theme='dark'}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
