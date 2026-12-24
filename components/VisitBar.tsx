"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { projects } from "@/lib/content";
import { getServerVisit, getVisit, setVisit, subscribeVisit } from "@/lib/visit";

/** Commandes affichées pendant la visite d'une boutique. */
export default function VisitBar() {
  const id = useSyncExternalStore(subscribeVisit, getVisit, getServerVisit);
  const exit = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!id) return;
    const before = document.activeElement as HTMLElement | null;
    exit.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setVisit(null);
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [id]);
  useEffect(() => () => setVisit(null), []);

  const p = id && projects.find((q) => q.title.toLowerCase().startsWith(id));
  if (!p) return null;
  return (
    <div className="visit" role="group" aria-label={`Dans la boutique ${p.title}`}>
      <button ref={exit} onClick={() => setVisit(null)}>Ressortir</button>
      {p.href && (
        <a href={p.href} target="_blank" rel="noreferrer">Visiter {p.href.replace(/^https?:\/\//, "")}</a>
      )}
    </div>
  );
}
