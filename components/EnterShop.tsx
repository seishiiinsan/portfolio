"use client";
import { enter, type ShopId } from "@/lib/visit";

/** Entrée au clavier : visible seulement au focus, en version 3D. */
export default function EnterShop({ id, title }: { id: ShopId; title: string }) {
  return (
    <button className="link enter-shop" onClick={() => enter(id)}>
      Entrer dans la boutique {title}
    </button>
  );
}
