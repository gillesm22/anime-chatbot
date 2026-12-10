import type { Outfit } from "@/lib/characters/types";
import type { SpriteStyle } from "@/lib/sprites/style";
import { OUTFIT_AVAILABILITY } from "@/lib/sprites/outfit-availability.generated";
import { OUTFIT_POSE_LOCKED } from "@/lib/sprites/pose-lock.generated";

// Single source of truth for selectable outfits. Labels live here; which ones a
// given character can actually wear (per style) comes from OUTFIT_AVAILABILITY,
// which is generated from the art on disk by scripts/scan-outfits.mjs. "default"
// is always available (it's the base body) and is prepended, not listed here.

export interface OutfitDef {
  id: Outfit;
  label: string;
}

export const OUTFIT_CATALOG: OutfitDef[] = [
  { id: "bikini-front", label: "Bikini" },
  { id: "bikini-back", label: "Bikini Back" },
  { id: "casual", label: "Casual" },
  { id: "formal", label: "Formal" },
  { id: "school", label: "School" },
  { id: "school-skimpy", label: "School+" },
  { id: "cheerleader", label: "Cheer" },
  { id: "cheer-extreme", label: "Cheer+" },
  { id: "maid", label: "Maid" },
  { id: "vampire", label: "Vampire" },
  { id: "nurse", label: "Nurse" },
  { id: "nurse-skimpy", label: "Nurse+" },
  { id: "cow", label: "Cow" },
  { id: "cowgirl", label: "Cowgirl" },
  { id: "demon", label: "Demon" },
  { id: "clown", label: "Clown" },
  { id: "flamenco", label: "Flamenco" },
  { id: "gyaru-extreme", label: "Gyaru+" },
];

const DEFAULT_DEF: OutfitDef = { id: "default", label: "Default" };

function availableIds(characterId: string, style: SpriteStyle): Outfit[] {
  return OUTFIT_AVAILABILITY[characterId]?.[style] ?? [];
}

/** Outfits this character can wear in this style — always leads with Default. */
export function availableOutfits(characterId: string, style: SpriteStyle): OutfitDef[] {
  const ids = new Set<Outfit>(availableIds(characterId, style));
  return [DEFAULT_DEF, ...OUTFIT_CATALOG.filter((o) => ids.has(o.id))];
}

/** True when the outfit has real art for this character + style (default always true). */
export function isOutfitAvailable(characterId: string, style: SpriteStyle, outfit: string): boolean {
  if (outfit === "default") return true;
  return (availableIds(characterId, style) as string[]).includes(outfit);
}

// ---------------------------------------------------------------------------
// Affinity-gated unlocks — closeness grants outfits, not just a title. Each
// outfit opens at a relationship level; the spicier it is, the higher it sits.
// A character only ever sees outfits they ALSO have art for (availability above).
// ---------------------------------------------------------------------------

const OUTFIT_UNLOCK_LEVEL: Partial<Record<Outfit, number>> = {
  casual: 1, school: 1,
  cheerleader: 2, cowgirl: 2,
  maid: 3, formal: 3, clown: 3, flamenco: 3,
  nurse: 4, vampire: 4,
  "bikini-front": 5, "bikini-back": 5,
  cow: 6, "cheer-extreme": 6,
  "school-skimpy": 7, "gyaru-extreme": 7,
  "nurse-skimpy": 8,
  demon: 9,
};

/** The relationship level at which an outfit becomes wearable (default 1). */
export function outfitUnlockLevel(outfit: string): number {
  if (outfit === "default") return 1;
  return OUTFIT_UNLOCK_LEVEL[outfit as Outfit] ?? 1;
}

/** True once the relationship level has reached an outfit's unlock. */
export function isOutfitUnlocked(outfit: string, level: number): boolean {
  return level >= outfitUnlockLevel(outfit);
}

/**
 * Outfits that FIRST open exactly at `level` for this character (art in either
 * style counts) — used to announce a level-up reward.
 */
export function outfitsUnlockedAtLevel(characterId: string, level: number): OutfitDef[] {
  const owned = new Set<string>([...availableIds(characterId, "2d"), ...availableIds(characterId, "3d")]);
  return OUTFIT_CATALOG.filter((o) => owned.has(o.id) && outfitUnlockLevel(o.id) === level);
}

/** The render file (relative to a style base path) for an outfit. */
export function outfitFile(outfit: Outfit): string {
  return outfit === "default" ? "body-neutral.png" : `body-${outfit}.png`;
}

/**
 * True when this outfit's body is pose-locked to the neutral canvas, so the head
 * library collages onto it cleanly and the character can emote while wearing it.
 * When false, the outfit renders with its own baked (neutral) face.
 */
export function isOutfitPoseLocked(characterId: string, style: SpriteStyle, outfit: string): boolean {
  if (outfit === "default") return false;
  return (OUTFIT_POSE_LOCKED[characterId]?.[style] as string[] | undefined)?.includes(outfit) ?? false;
}

// How each outfit reads in-world, so the character knows what she's wearing.
const OUTFIT_DESCRIPTION: Partial<Record<Outfit, string>> = {
  casual: "casual everyday clothes",
  formal: "an elegant formal dress",
  school: "your school uniform",
  "school-skimpy": "a daringly short version of your school uniform",
  cheerleader: "a cheerleader outfit",
  "cheer-extreme": "a skimpy, revealing cheerleader outfit",
  maid: "a maid outfit",
  vampire: "a gothic vampire outfit",
  nurse: "a nurse outfit",
  "nurse-skimpy": "a revealing nurse outfit",
  cow: "a cow-print costume",
  cowgirl: "a cowgirl outfit",
  demon: "a little demon costume, horns and all",
  clown: "a playful clown outfit",
  flamenco: "a flamenco dancer's dress",
  "gyaru-extreme": "a bold gyaru-style outfit",
  "bikini-front": "a bikini",
  "bikini-back": "a bikini",
};

/**
 * A short system-prompt note telling the character what she's currently wearing,
 * so the outfit is part of her context — not just a cosmetic sprite. Returns
 * undefined for the default look (nothing to mention).
 */
export function outfitContextLine(outfit: string): string | undefined {
  const desc = OUTFIT_DESCRIPTION[outfit as Outfit];
  if (!desc) return undefined;
  return `You are currently wearing ${desc}. You're aware of it and comfortable in it — let it color the moment naturally if it comes up (how it feels, how you look, the user's reaction), but don't force a mention every turn.`;
}
