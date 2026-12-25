"use client";
import dynamic from "next/dynamic";
import { Component, useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { getMode, getServerMode, setMode, subscribeMode } from "@/lib/mode";
import type { Fonts } from "./world/panels";
import { loadSky } from "@/lib/hour";
import { resetProgress } from "@/lib/progress";
import Loader from "./Loader";
import ScrollDriver from "./ScrollDriver";
import VisitBar from "./VisitBar";
import Whisper from "./Whisper";

const load = () => import("./world/World");
const World = dynamic(load, { ssr: false });

/** Si la 3D échoue (mémoire, pilote, réseau), le site bascule sur la version texte. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    setMode("text", false);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function WorldLayer() {
  const mode = useSyncExternalStore(subscribeMode, getMode, getServerMode);
  const [setup, setSetup] = useState<{ lite: boolean; fonts: Fonts } | null>(null);
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    if (mode !== "3d") {
      setSetup(null);
      setReady(false);
      return;
    }
    let live = true;
    resetProgress();
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    const lite = matchMedia("(pointer: coarse)").matches || innerWidth < 820 || memory <= 4;
    load(); // le code de la 3D part sans attendre les polices
    // Noms réels des polices générées par next/font.
    const css = getComputedStyle(document.documentElement);
    const fonts = { display: css.getPropertyValue("--display"), text: css.getPropertyValue("--text") };
    // Les panneaux sont dessinés en canvas : leurs polices doivent être prêtes avant.
    const faces = [`400 40px ${fonts.display}`, `500 40px ${fonts.text}`, `700 40px ${fonts.text}`].map((f) => document.fonts.load(f, "Àé"));
    Promise.allSettled([...faces, loadSky()]).then(() => live && setSetup({ lite, fonts }));
    return () => {
      live = false;
    };
  }, [mode]);

  return (
    <>
      <div className="world" data-ready={ready || undefined} aria-hidden>
        {setup && (
          <Guard>
            <World lite={setup.lite} fonts={setup.fonts} onReady={onReady} />
          </Guard>
        )}
      </div>
      {mode === "3d" && <ScrollDriver locked={!ready} />}
      {mode === "3d" && <VisitBar />}
      {mode === "3d" && <Whisper />}
      <Loader ready={ready} />
    </>
  );
}
