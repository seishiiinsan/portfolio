"use client";
import { useEffect, useState } from "react";
import { onSay } from "@/lib/surprise";

/** Le mot qui accompagne une surprise de la rue, le temps de le lire. */
export default function Whisper() {
  const [word, setWord] = useState({ text: "", n: 0 });
  useEffect(() => onSay((text) => setWord((w) => ({ text, n: w.n + 1 }))), []);
  useEffect(() => {
    if (!word.text) return;
    const t = setTimeout(() => setWord((w) => ({ ...w, text: "" })), 3600);
    return () => clearTimeout(t);
  }, [word]);
  return (
    <div className="whisper" role="status">
      {word.text && <span key={word.n}>{word.text}</span>}
    </div>
  );
}
