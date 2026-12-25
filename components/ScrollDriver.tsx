"use client";
import { useEffect, useRef } from "react";
import Lenis from "lenis";
import { ENTER, getVisit, isShop, NEARBY, setVisit, subscribeVisit, type PlaceId } from "@/lib/visit";
import { CHAPTERS, world } from "@/lib/world";

/**
 * Convertit le défilement natif en index fractionnaire de chapitre.
 * Les ancres sont mesurées dans le DOM : le contenu peut donc avoir
 * des hauteurs variables sans désynchroniser la caméra.
 * Tant que la rue charge (`locked`), le défilement attend.
 */
export default function ScrollDriver({ locked }: { locked: boolean }) {
  const scroller = useRef<Lenis | null>(null);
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
      scroller.current = lenis;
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
      setVisit(null);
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

    // Entrer dans une boutique : on se place d'abord devant, puis le défilement se fige.
    const onEnter = (e: Event) => {
      const id = (e as CustomEvent<PlaceId>).detail;
      const at = isShop(id) ? CHAPTERS.indexOf(id) : NEARBY[id];
      const i = Math.floor(at);
      const y = anchors[i] + ((anchors[i + 1] ?? anchors[i]) - anchors[i]) * (at - i);
      if (getVisit()) return;
      if (Math.abs(world.target - at) < 0.45) return setVisit(id);
      if (!lenis) {
        scrollTo(0, y);
        setVisit(id);
      } else lenis.scrollTo(y, { duration: 1.6, onComplete: () => setVisit(id) });
    };
    addEventListener(ENTER, onEnter);
    let since = 0;
    const offVisit = subscribeVisit(() => {
      const inside = getVisit() !== null;
      since = performance.now();
      // Lenis retient molette et doigt ; la barre de défilement reste, pour ne pas redimensionner la scène.
      if (inside) lenis?.stop();
      else lenis?.start();
    });
    // Vouloir défiler depuis l'intérieur, c'est vouloir repartir.
    const leave = () => {
      if (getVisit() && performance.now() - since > 1500) setVisit(null);
    };
    // À la borne, le doigt et les flèches servent à jouer ; devant le chat, le doigt caresse.
    const leaveByTouch = () => !["arcade", "chat"].includes(getVisit() ?? "") && leave();
    const onScrollKey = (e: KeyboardEvent) => ["ArrowDown", "ArrowUp", "PageDown", "PageUp"].includes(e.key) && getVisit() !== "arcade" && leave();
    addEventListener("wheel", leave, { passive: true });
    addEventListener("touchmove", leaveByTouch, { passive: true });
    addEventListener("keydown", onScrollKey);

    return () => {
      removeEventListener(ENTER, onEnter);
      removeEventListener("wheel", leave);
      removeEventListener("touchmove", leaveByTouch);
      removeEventListener("keydown", onScrollKey);
      offVisit();
      document.removeEventListener("click", onClick);
      cancelAnimationFrame(raf);
      lenis?.destroy();
      scroller.current = null;
      if (onScroll) removeEventListener("scroll", onScroll);
      removeEventListener("resize", measure);
      ro.disconnect();
      hero?.style.removeProperty("opacity");
    };
  }, []);

  useEffect(() => {
    if (!locked) return;
    const lenis = scroller.current;
    const hold = (e: KeyboardEvent) => ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"].includes(e.key) && e.preventDefault();
    lenis?.stop();
    addEventListener("keydown", hold);
    return () => {
      lenis?.start();
      removeEventListener("keydown", hold);
    };
  }, [locked]);

  return null;
}
