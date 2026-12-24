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

    const hero = document.querySelector<HTMLElement>(".hero-text");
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
      hero?.style.setProperty("opacity", String(Math.max(0, 1 - y / (innerHeight * 0.32))));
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
      lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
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

    // Les liens internes mènent à l'arrêt de caméra du chapitre, pas au haut de sa section.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="#"]');
      const i = a ? (CHAPTERS as readonly string[]).indexOf(a.hash.slice(1)) : -1;
      if (i < 0 || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      history.replaceState(null, "", a!.hash);
      if (lenis) lenis.scrollTo(anchors[i], { duration: 2.4 });
      else scrollTo(0, anchors[i]);
    };
    document.addEventListener("click", onClick);
    const start = (CHAPTERS as readonly string[]).indexOf(location.hash.slice(1));
    if (start > 0) {
      scrollTo(0, anchors[start]);
      world.current = world.target = start;
    }

    return () => {
      document.removeEventListener("click", onClick);
      cancelAnimationFrame(raf);
      lenis?.destroy();
      if (onScroll) removeEventListener("scroll", onScroll);
      removeEventListener("resize", measure);
      ro.disconnect();
      hero?.style.removeProperty("opacity");
    };
  }, []);

  return null;
}
