"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { profile, projects } from "@/lib/content";
import { machine, press, release } from "@/lib/arcade";
import { caress, cue } from "@/lib/surprise";
import { getServerVisit, getVisit, setVisit, subscribeVisit } from "@/lib/visit";

const jump = () => {
  const noise = press(machine.game);
  if (noise) cue(noise);
};
const land = () => release(machine.game);

/** Commandes affichées pendant une visite : boutique, borne d'arcade, chat ou ruelle. */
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

  // À la borne, tout l'écran sert de bouton ; au clavier, espace ou flèche du haut.
  useEffect(() => {
    if (id !== "arcade") return;
    const quits = (e: Event) => (e.target as Element | null)?.closest?.(".visit-quit, a, .nav button");
    const down = (e: PointerEvent) => e.button === 0 && !quits(e) && jump();
    const key = (e: KeyboardEvent) => {
      if (!["Space", "ArrowUp", "Enter"].includes(e.code) || quits(e)) return;
      e.preventDefault();
      if (!e.repeat) jump();
    };
    addEventListener("pointerdown", down);
    addEventListener("pointerup", land);
    addEventListener("pointercancel", land);
    addEventListener("keydown", key);
    addEventListener("keyup", land);
    return () => {
      removeEventListener("pointerdown", down);
      removeEventListener("pointerup", land);
      removeEventListener("pointercancel", land);
      removeEventListener("keydown", key);
      removeEventListener("keyup", land);
    };
  }, [id]);

  // Devant le chat, on le caresse du bout du doigt ou de la souris.
  useEffect(() => {
    if (id !== "chat") return;
    const stroke = (e: PointerEvent) => (e.type === "pointerdown" || e.buttons > 0) && !(e.target as Element | null)?.closest?.("a, button") && caress();
    addEventListener("pointerdown", stroke);
    addEventListener("pointermove", stroke);
    return () => {
      removeEventListener("pointerdown", stroke);
      removeEventListener("pointermove", stroke);
    };
  }, [id]);

  if (id === "chat")
    return (
      <div className="visit" role="group" aria-label="Le chat du quartier">
        <button ref={exit} className="visit-act" onClick={caress}>Caresser le chat</button>
        <button onClick={() => setVisit(null)}>Repartir</button>
      </div>
    );
  if (id === "ruelle") {
    const more = profile.links.find((l) => l.label === "LinkedIn");
    return (
      <div className="visit slow" role="group" aria-label="La ruelle du parcours">
        <button ref={exit} onClick={() => setVisit(null)}>Revenir dans la rue</button>
        {more && <a href={more.href} target="_blank" rel="noreferrer">Voir le profil LinkedIn</a>}
      </div>
    );
  }
  if (id === "arcade")
    return (
      <div className="visit" role="group" aria-label="Borne d'arcade Saute-flaques">
        <button ref={exit} className="visit-act">Sauter</button>
        <button className="visit-quit" onClick={() => setVisit(null)}>Quitter la borne</button>
      </div>
    );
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
