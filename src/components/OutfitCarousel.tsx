import { useRef } from "react";
import type { SpriteStyle } from "@/lib/sprites/style";
import { availableOutfits, outfitFile, isOutfitUnlocked, outfitUnlockLevel } from "@/lib/sprites/outfits";

export interface OutfitCarouselProps {
  characterId: string;
  basePath: string;
  style: SpriteStyle;
  accentColor: string;
  currentOutfit: string;
  onSelectOutfit: (outfit: string) => void;
  /** Current relationship level — outfits above it show locked. */
  level: number;
  isOpen: boolean;
  onClose: () => void;
}

export function OutfitCarousel({
  characterId,
  basePath,
  style,
  accentColor,
  currentOutfit,
  onSelectOutfit,
  level,
  isOpen,
  onClose,
}: OutfitCarouselProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  // Only ever show outfits that have real art for this character + style.
  const visibleOutfits = availableOutfits(characterId, style);
  const onlyDefault = visibleOutfits.length <= 1;

  return (
    <>
      <style>{`
        .outfit-carousel-scroll::-webkit-scrollbar {
          display: none;
        }
        .outfit-carousel-scroll {
          -ms-overflow-style: none;
          scrollbar-width: none;
          scroll-snap-type: x mandatory;
          scroll-behavior: smooth;
        }
        .outfit-carousel-panel {
          transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .outfit-thumb {
          transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.2s ease;
          scroll-snap-align: center;
        }
        .outfit-thumb:active {
          transform: scale(0.96);
        }
        .outfit-thumb-active {
          transform: scale(1.05);
        }
      `}</style>

      <div
        className="outfit-carousel-panel"
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 35,
          background: "var(--color-panel)",
          backdropFilter: "blur(14px)",
          WebkitBackdropFilter: "blur(14px)",
          borderTop: `1px solid var(--color-border)`,
          padding: "12px 12px 16px",
          transform: isOpen ? "translateY(0)" : "translateY(110%)",
          pointerEvents: isOpen ? "auto" : "none",
        }}
      >
        {/* Header row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "10px",
          }}
        >
          <span
            style={{
              fontSize: "11px",
              fontWeight: 600,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "var(--color-text-secondary)",
            }}
          >
            Outfits
          </span>
          <button
            onClick={onClose}
            style={{
              background: "var(--color-border)",
              border: "none",
              borderRadius: "50%",
              width: "24px",
              height: "24px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              color: "var(--color-text-secondary)",
              fontSize: "14px",
              lineHeight: 1,
              padding: 0,
            }}
            aria-label="Close outfit selector"
          >
            ✕
          </button>
        </div>

        {/* No-outfits hint (e.g. a character with no 3D wardrobe yet) */}
        {onlyDefault && (
          <p
            style={{
              fontSize: "11px",
              color: "var(--color-text-secondary)",
              margin: "0 0 10px",
              lineHeight: 1.4,
            }}
          >
            {style === "3d"
              ? "No 3D outfits yet for this character — switch to 2D for the full wardrobe."
              : "No outfits available for this character yet."}
          </p>
        )}

        {/* Scrollable thumbnail row */}
        <div
          ref={scrollRef}
          className="outfit-carousel-scroll"
          style={{
            display: "flex",
            flexDirection: "row",
            gap: "8px",
            overflowX: "auto",
            overflowY: "hidden",
            paddingBottom: "2px",
          }}
        >
          {visibleOutfits.map((outfit) => {
            const isActive = outfit.id === currentOutfit;
            const locked = !isOutfitUnlocked(outfit.id, level);
            return (
              <button
                key={outfit.id}
                className={`outfit-thumb${isActive ? " outfit-thumb-active" : ""}`}
                onClick={() => { if (!locked) onSelectOutfit(outfit.id); }}
                aria-disabled={locked}
                style={{
                  flex: "0 0 auto",
                  width: "60px",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "5px",
                  background: "transparent",
                  border: "none",
                  cursor: locked ? "not-allowed" : "pointer",
                  padding: 0,
                }}
                title={locked ? `Unlocks at Level ${outfitUnlockLevel(outfit.id)}` : outfit.label}
              >
                {/* Thumbnail card */}
                <div
                  style={{
                    width: "60px",
                    height: "90px",
                    borderRadius: "8px",
                    overflow: "hidden",
                    border: isActive
                      ? `2px solid ${accentColor}`
                      : "2px solid var(--color-toggle-bg)",
                    boxShadow: isActive
                      ? `0 0 12px ${accentColor}66, 0 0 24px ${accentColor}33, 0 0 4px ${accentColor}aa`
                      : "none",
                    background: "var(--color-hover-bg)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    position: "relative",
                  }}
                >
                  <img
                    src={`${basePath}/${outfitFile(outfit.id)}`}
                    alt={outfit.label}
                    onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      objectPosition: "top center",
                      display: "block",
                      filter: locked ? "grayscale(1) brightness(0.5)" : "none",
                      opacity: locked ? 0.7 : 1,
                    }}
                    draggable={false}
                  />
                  {locked && (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "2px",
                        color: "#fff",
                        textShadow: "0 1px 3px rgba(0,0,0,0.9)",
                        pointerEvents: "none",
                      }}
                    >
                      <span style={{ fontSize: "16px", lineHeight: 1 }}>🔒</span>
                      <span style={{ fontSize: "8px", fontWeight: 700, letterSpacing: "0.03em" }}>
                        Lv.{outfitUnlockLevel(outfit.id)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Label */}
                <span
                  style={{
                    fontSize: "8px",
                    color: locked ? "var(--color-text-secondary)" : isActive ? accentColor : "var(--color-inactive-nav)",
                    fontWeight: isActive ? 600 : 400,
                    letterSpacing: "0.02em",
                    textAlign: "center",
                    lineHeight: 1.2,
                    maxWidth: "60px",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    transition: "color 0.15s ease",
                  }}
                >
                  {outfit.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
