"use client";

import { getAffinity, getTitleForLevel } from "@/lib/affinity";
import { getLastSummary, getStrongestMemories } from "@/lib/memory";

// Client side of proactive presence. Pulls the relationship + memory context
// from localStorage and asks /api/opener for one in-character "she reaches out
// first" line. Returns null on any failure so the caller can fall back to the
// instant static greeting — this is best-effort flavor, never a blocker.

export async function fetchOpener(
  characterId: string,
  opts: {
    daysAbsent: number;
    outfit: string;
    userName: string | null;
    signal?: AbortSignal;
  }
): Promise<string | null> {
  try {
    const affinity = getAffinity(characterId);
    const summary = getLastSummary(characterId);
    const topMemories = getStrongestMemories(characterId, 4).map((m) => m.content);

    const res = await fetch("/api/opener", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: opts.signal,
      body: JSON.stringify({
        characterId,
        userName: opts.userName,
        daysAbsent: opts.daysAbsent,
        level: affinity.level,
        title: getTitleForLevel(characterId, affinity.level),
        streak: affinity.streak,
        outfit: opts.outfit,
        lastSummary: summary
          ? {
              text: summary.summary,
              mood: summary.mood,
              topics: summary.topicsDiscussed,
              emotionalHighlight: summary.emotionalHighlight,
            }
          : null,
        topMemories,
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as { line?: unknown };
    const line = typeof data.line === "string" ? data.line.trim() : "";
    return line.length > 1 ? line : null;
  } catch {
    return null;
  }
}
