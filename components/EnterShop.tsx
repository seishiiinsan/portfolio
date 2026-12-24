"use client";
import { enter, type PlaceId } from "@/lib/visit";

/** Entrée au clavier : visible seulement au focus, en version 3D. */
export default function EnterShop({ id, children }: { id: PlaceId; children: string }) {
  return (
    <button className="link enter-shop" onClick={() => enter(id)}>
      {children}
    </button>
  );
}
