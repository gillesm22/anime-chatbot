# HEXXII Quick-Wins Batch — Design Spec

**Date:** 2026-09-23
**Status:** Awaiting review
**Scope:** A focused batch of high-impact, low-risk changes across three areas —
fix broken functionality (A), upgrade the AI/chat layer without raising cost (B),
and polish the interface (C). No architectural rewrites.

---

## Background

A code-grounded review (not the CLAUDE.md, which is materially stale) found the
app healthy — 273 tests pass, save system and phone-remote subsystem are solid —
but surfaced several genuine regressions where advertised features are broken,
plus dated AI-model choices and shipped dead weight. This spec addresses the
highest-value subset as quick wins.

Verified facts driving this work (file:line):
- `characters/index.ts:8-14` registers only 5 characters — **Ticia is absent**,
  so `getCharacter("ticia")` returns `undefined` and `/api/chat` 400s for her.
- `quests.ts` supports 6 quest types, but `updateQuestProgress` is only ever
  called with `"interact"` (`InteractiveElements.tsx`), so `laugh / flustered /
  messages / gifts / headpat` quests can never complete.
- `useMessageHandler.ts:156` hard-codes `daysAbsent = 0` in the first-message
  greeting context (the on-mount greeting at `chat/[characterId]/page.tsx:130`
  already computes the real value via `recordVisit`).
- `api/chat/route.ts:15-26` tries OpenAI `gpt-4o` first; the Claude fallback list
  ends in `claude-3-5-haiku-20241022`, which is **retired (404)**. No prompt
  caching; the full ≤100-entry memory set is concatenated into every request.
- ~8 components are imported nowhere (dead); root `<title>` is still
  "Anime Chatbot"; `sw.js` references a PNG icon path the manifest doesn't ship;
  `elevenlabs` / `@elevenlabs/elevenlabs-js` deps are unused (TTS uses edge-tts).

## Non-goals

- No full light-mode audit (only the worst hardcoded-dark offenders).
- No authoring of Ticia's confession script or her scene/humming melodies
  (she'll be made safe and playable; richer content is a later task).
- No level-gated outfit unlocks (the doc claim is dropped, not implemented).
- No new features (multimodal, semantic memory, streaming TTS) — out of scope
  for a quick-wins pass.

---

## A · Fix what's broken

### A1 — Make Ticia a working character

**Problem:** Ticia has a full definition, sprites, voice, and affinity titles but
is unreachable in chat and invisible in the gallery, and several systems throw or
skip on her.

**Changes:**
1. `src/lib/characters/index.ts` — `import { ticia }` and add `ticia` to the
   `characters` map. (`ticia` is already typed `Character`, so this compiles.)
2. `src/app/gallery/page.tsx` — add Ticia to the hardcoded `CHARACTERS` list
   (`{ id: "ticia", name: "Ticia", color: <her theme.accent> }`). Her sprites
   already exist under `public/sprites/ticia/`. The `CharacterId` type is derived
   from the array, so it extends automatically.
3. `src/lib/confession.ts` — the real risk is `getConfessionScript` (line 425)
   **throws** for unknown ids and is rendered at `chat/[characterId]/page.tsx:447`.
   Fix by making `canConfess` (line 443) return `false` when
   `SCRIPTS[characterId]` is absent — this gates the trigger at `page.tsx:83` so
   the throwing `getConfessionScript` never renders for Ticia. Optionally also
   soften `getConfessionScript` to return `null` defensively.
4. `src/lib/crosschar.ts` — add `"ticia"` to `CHARACTER_IDS` (line 9). The prompt
   builders already contain `case "ticia"` branches, so this is a one-token,
   compile-safe change that fully enables her in the jealousy system.
5. `src/lib/humming.ts` — **required for a clean build:** `melodies` is
   `Record<CharacterId, NoteSpec[]>`, so adding `"ticia"` to the `CharacterId`
   union (line 6) also requires a `ticia:` entry in `melodies` (reuse Merrick's
   notes). `src/lib/sceneSounds.ts` needs **no** change — its per-character
   `switch` (line 532) has a graceful default, so Ticia gets scene audio with no
   bespoke melody. Adding a `ticia` melody case there is optional polish.

**Acceptance:** Selecting Ticia from the landing screen opens a working chat that
streams a reply; she appears in the gallery; no code path throws for `"ticia"`.

### A2 — Revive the quest board

**Problem:** 5 of 6 quest types never advance. The affinity events that should
drive them already fire; they just never call `updateQuestProgress`.

**Design:** Centralize quest progress at the single choke point where affinity
events flow, rather than sprinkling calls across the UI.

1. `src/hooks/useCharacterSession.ts` — inside `addAffinity` (line ~177), after
   `addAffinityPoints`, map the `AffinityEvent` type to a quest type and call
   `updateQuestProgress(characterId, questType)`:
   - `made_her_laugh → "laugh"`
   - `made_her_flustered → "flustered"`
   - `headpat → "headpat"`
   - `message_sent → "messages"`
2. `src/hooks/useMessageHandler.ts` — in `handleGift` (line ~256), add
   `updateQuestProgress(characterId, "gifts")` so gifts advance the gift quest
   (independent of the `message_sent` it already fires).
3. When `updateQuestProgress` returns `{ completed: true, quest }`, surface a
   lightweight toast reusing the existing milestone/save-toast pattern. (Optional
   but cheap; the claim UI in `QuestPanel` already handles the reward.)

**Acceptance:** Playing a session advances the matching quests on the Quests
panel; completing one shows feedback and can be claimed. Existing `interact`
quests still work.

**Note / accepted tradeoff:** a gift also fires `message_sent`, so it nudges the
`messages` quest by one as well. This is acceptable (a gift *is* an interaction);
not worth special-casing.

### A3 — Fix the first-message absence context

**Problem:** `useMessageHandler.ts:156` passes `daysAbsent = 0` to
`buildGreetingContext`, so the API's first-message system context never reflects
a real absence — even though the on-mount greeting (`chat page:130`) does.

**Design:** `recordVisit` mutates `lastVisit`, so it can't be called twice. The
chat page already has the real `daysAbsent` at mount. Capture it there (session
state or a ref exposed by `useCharacterSession`) and thread it into
`useMessageHandler` so `buildGreetingContext(characterId, realDaysAbsent, streak)`
uses the true value on the first message. Default to `0` if unavailable.

**Acceptance:** After a multi-day gap, the first message's system context (and the
resulting reply) reflects the absence, matching the on-mount greeting.

---

## B · AI quality (cost-aware — net-neutral to cheaper)

All of B is in `src/app/api/chat/route.ts` unless noted.

### B1 — Current model IDs

Replace the stale lists:
- **Claude (primary):** `["claude-sonnet-5", "claude-haiku-4-5"]` — drop the
  retired `claude-3-5-haiku-20241022`.
- **OpenAI (last-resort only):** keep `["gpt-4o", "gpt-4o-mini"]` for the case
  where no `ANTHROPIC_API_KEY` is set.

Pricing for reference (per 1M in/out): Sonnet 5 $2/$10 intro (through
2026-08-31, then $3/$15), Haiku 4.5 $1/$5. Both current-gen; both beat `gpt-4o`
on roleplay for this use case.

### B2 — Prefer Claude; honor the provider signal

Reorder provider selection to **Anthropic first, OpenAI fallback** (today it's
OpenAI-first and the `provider` field from the client is ignored). Respect an
explicit `provider` value when present so the plumbing that already flows
`aiProvider` through `useMessageHandler`/`streamChat` becomes meaningful; default
to Claude when unset.

### B3 — Trim the memory dump

**Problem:** `formatMemoriesForPrompt` (memory.ts) dumps the full ≤100-entry set
every turn — token cost that grows unbounded and dilutes focus.

**Design:** Bound the set inside `formatMemoriesForPrompt` (memory.ts:235, called
once at `useMessageHandler.ts:142`) — take the top N ≈ 25–30 via the existing
`getStrongestMemories` / `getRecentMemories` helpers before formatting, instead
of all ≤100. No signature change, no caller impact. Keep the existing
categorized formatting. Reduces input tokens (cost) and sharpens focus; the full
store still persists locally, only the prompt slice is bounded.

### B4 — Prompt caching (best-effort bonus)

Restructure the Anthropic call to send `system` as blocks:
1. A **stable prefix** block (`character.systemPrompt` + the static "How to talk"
   + `[Scene Changes]` + length instruction) with
   `cache_control: { type: "ephemeral" }`.
2. A **volatile** block (userName, memories, affinity, gift, hero, crosschar,
   minigame, typingHint, greeting, personality, hexx, discovery, language).

Move `userName` out of the current *prepend* position into the volatile block so
the cached prefix stays byte-stable. The OpenAI path keeps a single joined
system string (no caching there).

**Caveat (documented, not a blocker):** the cacheable-prefix minimum is ~2048
tokens; a per-character persona may sit near that line, so caching may not always
trigger. It costs nothing when it doesn't, and saves ~90% on the prefix when it
does. B3 (fewer tokens) is the reliable cost win; B4 is upside.

**Acceptance for B:** Chat works end-to-end on Claude; no 404s from retired IDs;
a session with many stored memories sends a bounded memory slice; where the
prefix is large enough, `usage.cache_read_input_tokens > 0` on the 2nd+ turn.

---

## C · Polish the interface

### C1 — Remove dead components
Delete the components imported nowhere (verified via search): `SpriteZone`,
`HairSwayCanvas`, `MoodIndicator`, `NotificationBadge`, `AffinityProgressBar`,
`CharacterCard`, and — orphaned once `CharacterCard` goes — `AffinityBadge`,
`StreakBadge`.

**One dependency to handle first:** `OutfitSelector` the *component* is unused,
but its exported `Outfit` **type** is still imported by `CharacterSprite.tsx:5`
and `OutfitCarousel.tsx:2`. Move the `Outfit` type into a shared location
(e.g. `characters/types.ts`), update those two imports, then delete
`OutfitSelector.tsx`. Re-run a search and `npm run build` after deletions to
confirm nothing dangles.

### C2 — Branding & PWA fixes
- `src/app/layout.tsx` — root metadata `<title>` "Anime Chatbot" → "HEXXII".
- `public/sw.js` — fix the notification icon path to a file that actually ships
  (align with `manifest.json`'s icons).
- `package.json` — remove unused `elevenlabs` and `@elevenlabs/elevenlabs-js`
  (TTS uses `@andresaya/edge-tts`). Keep `@anthropic-ai/sdk` — it **is** used.

### C3 — Light-mode dark patches (worst offenders only)
Fix the most visible hardcoded-dark inline styles that leave dark patches in
light mode — landing page background and the chat scene-picker / menu overlays —
by routing them through the existing CSS-variable theme tokens. Scope: the
handful of biggest offenders, not an exhaustive audit.

### C4 — Sync CLAUDE.md
Update the stale claims: dual-provider (not OpenAI-only), 10 affinity levels
(not 5), no per-level outfit unlocks, VNMenu (not BottomNav), ~45 components,
`/remote` subsystem exists, Ticia now playable.

---

## Sequencing & verification

Suggested order: **A → B → C** (restore function, then quality, then polish).
Groups are independent; each can ship on its own.

Verification per group:
- **A:** run the app, select Ticia and chat; play a session and watch quests
  advance and complete; simulate an absence and confirm greeting context.
- **B:** run a chat turn, confirm it streams from Claude; check no retired-ID
  error; inspect a request with many memories for a bounded slice.
- **C:** toggle light/dark on landing + chat; confirm tab title reads HEXXII;
  `npm run build` clean after component deletions; `npm test` green.

Run the full `npm test` suite (currently 273 passing) after each group; no test
regressions permitted.

## Build-safety (verified against the codebase)

Assumptions checked before finalizing this spec:
- `ticia` exports as `Character`; drops into the `characters` map with no type error.
- Quest-map keys (`made_her_laugh`, `made_her_flustered`, `headpat`,
  `message_sent`) all exist in `AffinityEvent["type"]`; no `gift` event exists,
  confirming gifts must be handled in `handleGift`.
- `@anthropic-ai/sdk@0.52.0` carries `cache_control` in its message types — the
  system-array caching restructure (B4) compiles; prompt caching is GA (no beta
  header).
- The 8 dead components are imported nowhere; only `OutfitSelector`'s `Outfit`
  type is still referenced (handled in C1).
- `humming.ts` needs a `ticia` melody entry (Record completeness);
  `sceneSounds.ts` needs no change (switch defaults gracefully).
- `formatMemoriesForPrompt` is the single memory-string builder (one caller) — a
  contained trim point for B3.

## Risks

- Deleting components (C1) could hit a dynamic/lazy import a static search misses
  — mitigate by grep-verifying each and building after.
- Provider reorder (B2) shifts default traffic to the Anthropic key — intended,
  but requires `ANTHROPIC_API_KEY` present in `.env.local`.
- Prompt-cache restructure (B4) must keep the stable prefix byte-identical across
  turns or it silently won't cache — verify via `usage`.
