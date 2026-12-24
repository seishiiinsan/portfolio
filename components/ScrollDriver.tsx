"use client";
import { useEffect } from "react";
import Lenis from "lenis";
import { CHAPTERS, world } from "@/lib/world";

/**
 * Convertit le défilement natif en index fractionnaire de chapitre.
 * Les ancres sont mesurées dans le DOM : le contenu peut donc avoir
 * des hauteurs variables sans désynchroniser la caméra.
 */
export default function ScrollDriver() {
  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    world.reduced = reduced;

    let anchors: number[] = [];
    const measure = () => {
      const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
      anchors = CHAPTERS.map((id) => {
        const el = document.getElementById(id);
        if (!el) return 0;
        const y = el.offsetTop + el.offsetHeight / 2 - innerHeight / 2;
        return Math.min(Math.max(y, 0), max);
      });
      anchors[0] = 0;
      anchors[anchors.length - 1] = max;
      for (let i = 1; i < anchors.length; i++) anchors[i] = Math.max(anchors[i], anchors[i - 1] + 1);
    };

    const update = (y: number) => {
      let i = 0;
      while (i < anchors.length - 2 && y > anchors[i + 1]) i++;
      const f = (y - anchors[i]) / (anchors[i + 1] - anchors[i]);
      world.target = Math.min(Math.max(i + f, 0), CHAPTERS.length - 1);
    };

    measure();
    const ro = new ResizeObserver(() => {
      measure();
      update(scrollY);
    });
    ro.observe(document.body);
    addEventListener("resize", measure);

    let lenis: Lenis | null = null;
    let raf = 0;
    let onScroll: (() => void) | null = null;

    if (!reduced) {
      lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, anchors: true });
      lenis.on("scroll", (l: Lenis) => update(l.scroll));
      const tick = (t: number) => {
        lenis?.raf(t);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    } else {
      onScroll = () => update(scrollY);
      addEventListener("scroll", onScroll, { passive: true });
    }
    update(scrollY);

    return () => {
      cancelAnimationFrame(raf);
      lenis?.destroy();
      if (onScroll) removeEventListener("scroll", onScroll);
      removeEventListener("resize", measure);
      ro.disconnect();
    };
  }, []);

  return null;
}
