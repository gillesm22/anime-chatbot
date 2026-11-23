import type { Character } from "./types";
import { arisu } from "./arisu";
import { marin } from "./marin";
import { suzuka } from "./suzuka";
import { kurisu } from "./kurisu";
import { merrick } from "./merrick";
import { ticia } from "./ticia";

export const characters: Record<string, Character> = {
  arisu,
  marin,
  suzuka,
  kurisu,
  merrick,
  ticia,
};

export function getCharacter(id: string): Character | undefined {
  return characters[id];
}

export type { Character, Expression, ExpressionMapping, ThemeColors, SpriteConfig } from "./types";
