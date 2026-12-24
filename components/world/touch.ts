import type { ThreeEvent } from "@react-three/fiber";
import { getVisit } from "@/lib/visit";

/** La page entière sert de source d'événements : un clic sur un bouton du site n'est pas un clic dans la rue. */
const inStreet = (e: ThreeEvent<MouseEvent>) => !getVisit() && !(e.nativeEvent.target as Element | null)?.closest?.("a, button");

/** Rend un objet de la rue cliquable ; `reach` : distance au-delà de laquelle il ne répond plus. */
export function touchable(act: (e: ThreeEvent<MouseEvent>) => void, reach = Infinity) {
  return {
    onClick: (e: ThreeEvent<MouseEvent>) => {
      if (!inStreet(e) || e.distance > reach) return;
      e.stopPropagation();
      act(e);
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      if (!getVisit() && e.distance < reach) document.body.style.cursor = "pointer";
    },
    onPointerOut: () => void (document.body.style.cursor = ""),
  };
}
