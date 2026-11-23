// src/app/page.tsx
"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { characters } from "@/lib/characters";
import { startAmbientMusic } from "@/lib/ambient";
import { canClaimReward, claimReward, getRewardState, type DailyReward } from "@/lib/dailyRewards";
import { addAffinityPoints, getAffinity } from "@/lib/affinity";
import { DailyRewardModal } from "@/components/DailyRewardModal";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LanguageToggle } from "@/components/LanguageToggle";
import { getHeroConfig, HERO_CLASS_MAP, isFirstRun } from "@/lib/heroAvatar";
import { BloodBat } from "@/components/BloodBat";
import { OnboardingOverlay } from "@/components/OnboardingOverlay";
import { AwayNotificationStack } from "@/components/AwayNotificationStack";
import { HomepageScene } from "@/components/HomepageScene";
import { CharacterLineup } from "@/components/CharacterLineup";
import { CharacterTransition } from "@/components/CharacterTransition";

function StatChip({ icon, label, accent }: { icon: string; label: string; accent: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full"
      style={{
        padding: "5px 12px",
        fontSize: 12,
        fontWeight: 500,
        color: "rgba(255,255,255,0.88)",
        background: "var(--color-surface-alpha, rgba(10,6,18,0.55))",
        border: `1px solid ${accent}44`,
        boxShadow: `0 2px 10px rgba(0,0,0,0.3), inset 0 0 12px ${accent}14`,
        backdropFilter: "blur(10px)",
        WebkitBackdropFilter: "blur(10px)",
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ fontSize: 13 }}>{icon}</span>
      <span>{label}</span>
    </span>
  );
}

function ClientOnly({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <div className="min-h-screen bg-bg" />;
  return <>{children}</>;
}

export default function Home() {
  return (
    <ClientOnly>
      <HomeContent />
    </ClientOnly>
  );
}

function HomeContent() {
  const characterList = Object.values(characters);
  const [showOnboarding, setShowOnboarding] = useState(() => isFirstRun());
  const [showReward, setShowReward] = useState(false);
  const [pendingReward, setPendingReward] = useState<{ reward: DailyReward; streak: number } | null>(null);
  const [totalMessages, setTotalMessages] = useState(0);
  const [daysActive, setDaysActive] = useState(0);
  const [lastCharacterId, setLastCharacterId] = useState<string | null>(null);
  const [streak, setStreak] = useState(0);
  const [topAffinity, setTopAffinity] = useState<{ id: string; level: number; levelName: string } | null>(null);
  const [transition, setTransition] = useState<{
    characterId: string;
    accentColor: string;
    originX: number;
    originY: number;
  } | null>(null);

  // Daily reward check
  useEffect(() => {
    if (canClaimReward()) {
      const { reward, newStreak } = claimReward();
      setPendingReward({ reward, streak: newStreak });
      setShowReward(true);
      for (const char of characterList) {
        addAffinityPoints(char.id, { type: "daily_visit" });
      }
    }
  }, []);

  // Stats + progression surface (last played, streak, top affinity)
  useEffect(() => {
    let totalMsgs = 0;
    const uniqueDays = new Set<string>();
    let lastChar: string | null = null;
    let lastTs = 0;
    for (const char of characterList) {
      try {
        const raw = localStorage.getItem(`anime-chatbot-history-${char.id}`);
        if (raw) {
          const msgs = JSON.parse(raw);
          totalMsgs += msgs.length;
          for (const msg of msgs) {
            if (msg.timestamp) {
              uniqueDays.add(new Date(msg.timestamp).toDateString());
              const t = new Date(msg.timestamp).getTime();
              if (t > lastTs) { lastTs = t; lastChar = char.id; }
            }
          }
        }
      } catch {}
    }
    setTotalMessages(totalMsgs);
    setDaysActive(uniqueDays.size);
    setLastCharacterId(lastChar);

    // Streak (reflects today's auto-claim, which runs in the effect above).
    setStreak(getRewardState().currentStreak);

    // Highest-affinity companion, for the progression chip.
    let best: { id: string; level: number; levelName: string } | null = null;
    for (const char of characterList) {
      const a = getAffinity(char.id);
      if (!best || a.level > best.level) {
        best = { id: char.id, level: a.level, levelName: a.levelName };
      }
    }
    setTopAffinity(best && best.level > 0 ? best : null);
  }, []);

  // Ambient music
  useEffect(() => {
    const startMusic = () => {
      startAmbientMusic();
      document.removeEventListener("click", startMusic);
      document.removeEventListener("keydown", startMusic);
    };
    document.addEventListener("click", startMusic);
    document.addEventListener("keydown", startMusic);
    return () => {
      document.removeEventListener("click", startMusic);
      document.removeEventListener("keydown", startMusic);
    };
  }, []);

  const handleCharacterSelect = useCallback((characterId: string, rect: DOMRect) => {
    const character = characters[characterId];
    if (!character || transition) return;
    setTransition({
      characterId,
      accentColor: character.theme.accent,
      originX: rect.left + rect.width / 2,
      originY: rect.top + rect.height / 3,
    });
  }, [transition]);

  return (
    <div style={{ position: "fixed", inset: 0, overflow: "hidden", background: "var(--color-bg, #0a0612)" }}>
      {/* Scene: background + parallax + particles + lighting */}
      <HomepageScene />

      {/* Navigation pill — top right */}
      <div
        className="absolute top-4 right-4 z-30 flex items-center gap-1.5 px-2 py-1.5 rounded-full"
        style={{
          background: "var(--color-surface-alpha, rgba(10,6,18,0.6))",
          backdropFilter: "blur(12px)",
          border: "1px solid rgba(255,255,255,0.08)",
        }}
      >
        <ThemeToggle />
        <LanguageToggle />
        <Link href="/profile" className="text-text hover:opacity-70 transition-all p-1.5 rounded-lg hover:bg-white/5" title="Profile">
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
            <circle cx="8" cy="5" r="3" stroke="currentColor" strokeWidth="1.2" />
            <path d="M2 14c0-2.5 2.5-4.5 6-4.5s6 2 6 4.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        </Link>
        <Link href="/gallery" className="text-text hover:opacity-70 transition-all p-1.5 rounded-lg hover:bg-white/5" title="Gallery">
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
            <rect x="1.5" y="2.5" width="5" height="5" rx="0.8" stroke="currentColor" strokeWidth="1.2" />
            <rect x="9.5" y="2.5" width="5" height="5" rx="0.8" stroke="currentColor" strokeWidth="1.2" />
            <rect x="1.5" y="9.5" width="5" height="5" rx="0.8" stroke="currentColor" strokeWidth="1.2" />
            <rect x="9.5" y="9.5" width="5" height="5" rx="0.8" stroke="currentColor" strokeWidth="1.2" />
          </svg>
        </Link>
        <Link href="/settings" className="text-text hover:opacity-70 transition-all p-1.5 rounded-lg hover:bg-white/5" title="Settings">
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
            <path d="M6.86 1.45a1.2 1.2 0 0 1 2.28 0l.27.82a1.2 1.2 0 0 0 1.52.74l.82-.27a1.2 1.2 0 0 1 1.61 1.61l-.27.82a1.2 1.2 0 0 0 .74 1.52l.82.27a1.2 1.2 0 0 1 0 2.28l-.82.27a1.2 1.2 0 0 0-.74 1.52l.27.82a1.2 1.2 0 0 1-1.61 1.61l-.82-.27a1.2 1.2 0 0 0-1.52.74l-.27.82a1.2 1.2 0 0 1-2.28 0l-.27-.82a1.2 1.2 0 0 0-1.52-.74l-.82.27a1.2 1.2 0 0 1-1.61-1.61l.27-.82a1.2 1.2 0 0 0-.74-1.52l-.82-.27a1.2 1.2 0 0 1 0-2.28l.82-.27a1.2 1.2 0 0 0 .74-1.52l-.27-.82A1.2 1.2 0 0 1 4.25 1.9l.82.27a1.2 1.2 0 0 0 1.52-.74l.27-.82Z" stroke="currentColor" strokeWidth="1.2" />
            <circle cx="8" cy="8" r="2.2" stroke="currentColor" strokeWidth="1.2" />
          </svg>
        </Link>
      </div>

      {/* Title area — top center */}
      <div className="absolute top-4 left-4 right-4 sm:top-6 sm:left-0 sm:right-0 z-20 text-left sm:text-center pointer-events-none" style={{ animation: "fadeIn 0.8s ease-out" }}>
        <h1
          className="text-lg sm:text-4xl md:text-5xl font-light tracking-[0.08em] sm:tracking-[0.3em] uppercase bg-clip-text text-transparent mb-1"
          style={{ backgroundImage: "linear-gradient(to right, #f472b6, #e53935, #fb923c, #a78bfa, #7b1fa2)" }}
        >
          LOVE-CHAN
        </h1>
        <p className="text-sm tracking-wide hidden sm:flex items-center justify-center gap-2" style={{ color: "rgba(255,255,255,0.4)" }}>
          <img
            src="/sprites/hexx/neutral.png"
            alt="Hexx"
            className="inline-block rounded-full"
            style={{ width: 28, height: 28, objectFit: "cover", filter: "drop-shadow(0 0 4px rgba(229,57,53,0.4))" }}
            draggable={false}
          />
          <span>Choose Your Companion</span>
        </p>

        {/* Hero badge */}
        {!isFirstRun() && (() => {
          const hero = getHeroConfig();
          const classDef = HERO_CLASS_MAP[hero.classId];
          return (
            <div className="hidden sm:inline-flex items-center gap-2 mt-2 px-3 py-1 rounded-full pointer-events-auto" style={{
              background: "var(--color-surface-alpha, rgba(10,6,18,0.5))",
              border: `1px solid ${classDef.theme.accent}33`,
              fontSize: 11,
              color: classDef.theme.accent,
            }}>
              <img
                src={classDef.avatarPath}
                alt={classDef.label}
                className="rounded-full"
                style={{ width: 20, height: 20, border: `1px solid ${classDef.theme.accent}44` }}
                draggable={false}
              />
              <span>{hero.name} · {classDef.title}</span>
            </div>
          );
        })()}

      </div>

      {/* Progression hub — Continue CTA + stat strip, centered in the middle */}
      <div
        className="absolute left-0 right-0 z-[15] flex flex-col items-center gap-3.5 px-4"
        style={{ top: "43%", transform: "translateY(-50%)", pointerEvents: "none" }}
      >
        {lastCharacterId && characters[lastCharacterId] && (() => {
          const c = characters[lastCharacterId];
          const a = getAffinity(lastCharacterId);
          return (
            <button
              onClick={(e) => handleCharacterSelect(lastCharacterId, e.currentTarget.getBoundingClientRect())}
              className="group inline-flex items-center gap-3 rounded-full transition-transform hover:scale-[1.03] active:scale-95"
              style={{
                pointerEvents: "auto",
                padding: "10px 22px 10px 10px",
                background: `linear-gradient(135deg, ${c.theme.accent}f2, ${c.theme.accent}b0)`,
                border: `1px solid ${c.theme.accent}`,
                boxShadow: `0 10px 34px ${c.theme.accent}55, 0 2px 10px rgba(0,0,0,0.45)`,
                color: "#fff",
                backdropFilter: "blur(8px)",
              }}
            >
              <img
                src={`${c.sprite.basePath}/body-neutral.png`}
                alt={c.name}
                draggable={false}
                style={{
                  width: 46, height: 46, borderRadius: "50%",
                  objectFit: "cover", objectPosition: "center top",
                  border: "2px solid rgba(255,255,255,0.55)", flexShrink: 0,
                  background: "rgba(0,0,0,0.2)",
                }}
              />
              <span className="text-left leading-tight">
                <span className="block" style={{ fontSize: 10.5, letterSpacing: "0.12em", textTransform: "uppercase", opacity: 0.85 }}>
                  Continue with
                </span>
                <span className="block" style={{ fontSize: 18, fontWeight: 700 }}>{c.name}</span>
                <span className="block" style={{ fontSize: 11, opacity: 0.92 }}>Lv.{a.level} · pick up where you left off</span>
              </span>
              <span className="transition-transform group-hover:translate-x-0.5" style={{ fontSize: 20, marginLeft: 4, marginRight: 4 }}>›</span>
            </button>
          );
        })()}

        {/* Stat strip */}
        {(streak > 0 || topAffinity || totalMessages > 0) && (
          <div className="flex flex-wrap items-center justify-center gap-2" style={{ pointerEvents: "auto" }}>
            {streak > 0 && <StatChip icon="🔥" label={`${streak}-day streak`} accent="#fb923c" />}
            {topAffinity && characters[topAffinity.id] && (
              <StatChip icon="♡" label={`Lv.${topAffinity.level} ${characters[topAffinity.id].name}`} accent={characters[topAffinity.id].theme.accent} />
            )}
            {totalMessages > 0 && <StatChip icon="💬" label={`${totalMessages.toLocaleString()} messages`} accent="#a78bfa" />}
            {daysActive > 0 && <StatChip icon="📅" label={`${daysActive} ${daysActive === 1 ? "day" : "days"}`} accent="#f472b6" />}
          </div>
        )}
      </div>

      {/* Characters standing in the scene */}
      <CharacterLineup onSelect={handleCharacterSelect} />

      {/* BloodBat */}
      <div className="relative z-10">
        <BloodBat accentColor="#b71c1c" landingMode />
      </div>

      {/* Away notifications */}
      <AwayNotificationStack />

      {/* Onboarding overlay */}
      {showOnboarding && (
        <OnboardingOverlay onComplete={() => setShowOnboarding(false)} />
      )}

      {/* Daily reward modal */}
      {showReward && pendingReward && (
        <DailyRewardModal
          reward={pendingReward.reward}
          streak={pendingReward.streak}
          onClaim={() => setShowReward(false)}
        />
      )}

      {/* Character transition wipe */}
      {transition && (
        <CharacterTransition
          characterId={transition.characterId}
          accentColor={transition.accentColor}
          originX={transition.originX}
          originY={transition.originY}
        />
      )}
    </div>
  );
}
