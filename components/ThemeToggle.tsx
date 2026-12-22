"use client";

export default function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    const apply = () => {
      root.dataset.theme = next;
      try {
        localStorage.setItem("theme", next);
      } catch {}
    };
    const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
    if (doc.startViewTransition) doc.startViewTransition(apply);
    else apply();
  };
  return (
    <button className="pill" onClick={toggle} aria-label="Changer de thème">
      <span className="theme-light">Clair</span>
      <span className="theme-dark">Sombre</span>
    </button>
  );
}
