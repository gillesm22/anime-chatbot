"use client";

import { useSpriteStyle, hasV3, type SpriteStyle } from "@/lib/sprites/style";

const STYLES: SpriteStyle[] = ["2d", "3d"];

export function SpriteStyleToggle({
  characterId,
  accent = "#a78bfa",
}: {
  characterId: string;
  accent?: string;
}) {
  const [style, setStyle] = useSpriteStyle(characterId);

  // Only characters with a finalized 3D set get the toggle.
  if (!hasV3(characterId)) return null;

  return (
    <div
      role="group"
      aria-label="Character art style"
      title="Switch this character between 2D and 3D art"
      style={{
        display: "inline-flex",
        alignItems: "center",
        height: "24px",
        borderRadius: "999px",
        overflow: "hidden",
        border: "1px solid var(--color-progress-track, rgba(255,255,255,0.15))",
        backgroundColor: "var(--color-toggle-bg, rgba(255,255,255,0.06))",
      }}
    >
      {STYLES.map((s) => {
        const active = style === s;
        return (
          <button
            key={s}
            type="button"
            onClick={() => setStyle(s)}
            aria-pressed={active}
            style={{
              height: "100%",
              padding: "0 9px",
              border: "none",
              cursor: "pointer",
              fontSize: "10px",
              fontWeight: 700,
              letterSpacing: "0.05em",
              color: active ? "#fff" : "rgba(255,255,255,0.5)",
              backgroundColor: active ? accent : "transparent",
              transition: "background-color 200ms ease, color 200ms ease",
            }}
          >
            {s.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}
