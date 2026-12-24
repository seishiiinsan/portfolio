"use client";
import { useEffect, useRef, useState } from "react";
import { profile } from "@/lib/content";
import { getProgress } from "@/lib/progress";

const WORDS = profile.name.split(" ");
const COUNT = WORDS.join("").length;

/**
 * Écran d'attente : l'enseigne au nom de Gabin s'allume lettre à lettre avec le chargement.
 * Présent dans le HTML dès la première image, il ne s'affiche qu'en version 3D ; chaque fête
 * y a ses couleurs, sa phrase et ce qui tombe du ciel (globals.css).
 */
export default function Loader({ ready }: { ready: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const el = root.current!;
    const letters = el.querySelectorAll<HTMLElement>("i");
    const count = el.querySelector("b")!;
    let raf = 0;
    let last = performance.now();
    let shown = Number(el.ariaValueNow) / 100;
    setDone(false);
    const tick = (now: number) => {
      const goal = ready ? 1 : getProgress();
      // L'affichage rattrape la vraie valeur en douceur, puis vite une fois la rue prête.
      shown += (goal - shown) * (1 - Math.exp((-(now - last) / 1000) * (ready ? 14 : 6)));
      last = now;
      if (ready && shown > 0.985) shown = 1;
      const percent = String(Math.floor(shown * 100));
      if (el.ariaValueNow !== percent) {
        el.ariaValueNow = percent;
        count.textContent = `${percent} %`;
        letters.forEach((l, i) => l.toggleAttribute("data-on", shown >= (i + 1) / COUNT));
      }
      if (shown === 1) setDone(true);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ready]);

  return (
    <div ref={root} className="loader" data-done={done || undefined} role="progressbar" aria-label="Chargement de la rue" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0}>
      <p className="loader-sign" aria-hidden>
        {WORDS.map((w) => (
          <span key={w}>{[...w].map((c, i) => <i key={i}>{c}</i>)}</span>
        ))}
      </p>
      <p className="loader-count" aria-hidden><b>0 %</b></p>
    </div>
  );
}
