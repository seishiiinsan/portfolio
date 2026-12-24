"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getMode, getServerMode, subscribeMode } from "@/lib/mode";

/** Le son est coupé à chaque visite : il ne démarre que sur ce bouton. */
export default function SoundToggle() {
  const mode = useSyncExternalStore(subscribeMode, getMode, getServerMode);
  const [on, setOn] = useState(false);
  const stop = useRef<() => void>(undefined);

  const turnOff = useCallback(() => {
    stop.current?.();
    stop.current = undefined;
    setOn(false);
  }, []);
  const turnOn = () => {
    // Le contexte doit naître dans le clic, sinon Safari le garde muet.
    const ctx = new AudioContext();
    void ctx.resume();
    let live = true;
    stop.current = () => {
      live = false;
      void ctx.close();
    };
    setOn(true);
    void import("@/lib/sound").then((m) => m.startAmbience(ctx)).then((a) => {
      if (live) stop.current = a.stop;
      else a.stop();
    });
  };

  useEffect(() => {
    if (mode !== "3d") turnOff();
  }, [mode, turnOff]);
  useEffect(() => turnOff, [turnOff]);

  if (mode !== "3d") return null;
  return (
    <button className="sound-toggle" aria-label="Son" aria-pressed={on} onClick={on ? turnOff : turnOn}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
        {on ? <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.3a8 8 0 0 1 0 11.4" /> : <path d="m16 9.5 5 5m0-5-5 5" />}
      </svg>
      <span>Son</span>
    </button>
  );
}
