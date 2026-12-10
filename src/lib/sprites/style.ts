"use client";

import { useState, useEffect, useCallback } from "react";

// 2D/3D sprite style, chosen per character and remembered in localStorage.
// "3d" is only ever offered for characters whose V3 set exists under
// public/sprites/v3/{id}/ (base + 15 expression faces). Default is "2d".

export type SpriteStyle = "2d" | "3d";

// Characters with a finalized V3 ("3D") sprite set promoted to public/sprites/v3/{id}/
// (base body-neutral + 15 expression faces). All six are complete.
export const V3_CHARACTERS = new Set<string>([
  "merrick",
  "kurisu",
  "suzuka",
  "marin",
  "ticia",
  "arisu",
]);

const storageKey = (id: string) => `anime-chatbot-sprite-style-${id}`;
const STYLE_EVENT = "sprite-style-change";

export function hasV3(characterId: string): boolean {
  return V3_CHARACTERS.has(characterId);
}

export function getSpriteStyle(characterId: string): SpriteStyle {
  if (!hasV3(characterId)) return "2d";
  try {
    return localStorage.getItem(storageKey(characterId)) === "3d" ? "3d" : "2d";
  } catch {
    return "2d";
  }
}

export function setSpriteStyle(characterId: string, style: SpriteStyle): void {
  try {
    localStorage.setItem(storageKey(characterId), style);
  } catch {
    // ignore (private mode / blocked storage) — selection just won't persist
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STYLE_EVENT, { detail: { characterId, style } }));
  }
}

// The sprite directory for the chosen style. Falls back to 2D whenever 3D
// isn't available for this character.
export function spriteBasePath(characterId: string, style: SpriteStyle): string {
  return style === "3d" && hasV3(characterId)
    ? `/sprites/v3/${characterId}`
    : `/sprites/${characterId}`;
}

// React binding: current style + a setter, kept in sync across components
// (and tabs) via the custom event and the storage event.
export function useSpriteStyle(characterId: string): [SpriteStyle, (s: SpriteStyle) => void] {
  const [style, setStyle] = useState<SpriteStyle>("2d");

  useEffect(() => {
    setStyle(getSpriteStyle(characterId));
    const sync = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail || detail.characterId === characterId) {
        setStyle(getSpriteStyle(characterId));
      }
    };
    window.addEventListener(STYLE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(STYLE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [characterId]);

  const update = useCallback(
    (s: SpriteStyle) => setSpriteStyle(characterId, s),
    [characterId]
  );

  return [style, update];
}
