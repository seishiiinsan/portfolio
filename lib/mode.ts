export type Mode = "3d" | "text";
const EVENT = "modechange";

/** Exécuté dans <head> avant le premier rendu : évite tout clignotement entre les deux versions. */
export const modeScript = `(function(){var m='text';try{var ok=!!document.createElement('canvas').getContext('webgl2');var s=localStorage.getItem('mode');var calm=matchMedia('(prefers-reduced-motion: reduce)').matches||(navigator.connection&&navigator.connection.saveData);m=ok?(s==='3d'||s==='text'?s:(calm?'text':'3d')):'text';if(!ok)document.documentElement.dataset.nowebgl=''}catch(e){}document.documentElement.dataset.mode=m})()`;

export const getMode = (): Mode => (document.documentElement.dataset.mode === "3d" ? "3d" : "text");
export const getServerMode = (): Mode => "text";

export function setMode(mode: Mode, remember = true) {
  document.documentElement.dataset.mode = mode;
  if (remember) {
    try {
      localStorage.setItem("mode", mode);
    } catch {}
  }
  dispatchEvent(new Event(EVENT));
}

export function subscribeMode(cb: () => void) {
  addEventListener(EVENT, cb);
  return () => removeEventListener(EVENT, cb);
}
