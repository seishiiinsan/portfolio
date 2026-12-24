"use client";
import { useSyncExternalStore } from "react";
import { getMode, getServerMode, setMode, subscribeMode } from "@/lib/mode";

export default function ModeToggle() {
  const mode = useSyncExternalStore(subscribeMode, getMode, getServerMode);
  const next = mode === "3d" ? "text" : "3d";
  return (
    <button
      className="mode-toggle"
      onClick={() => {
        setMode(next);
        scrollTo(0, 0);
      }}
    >
      {mode === "3d" ? "Version texte" : "Version 3D"}
    </button>
  );
}
