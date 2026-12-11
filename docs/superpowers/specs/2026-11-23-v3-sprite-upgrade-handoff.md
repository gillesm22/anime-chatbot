# V3 Sprite Upgrade + 2D/3D Toggle — HANDOFF (2026-11-23)

> **✅ RESOLVED (2026-12-10).** This whole effort is DONE and shipped to
> `master` (commits `a8f4cd0` + `e4f1b4f`). All six characters have a complete,
> canvas-normalized (832×1216) V3 set under `public/sprites/v3/{char}/` — base +
> 15 expression faces + outfits. The "ONE BLOCKER — 43 missing expressions"
> below is obsolete; every expression exists. The 2D/3D toggle is built and
> wired: `src/lib/sprites/style.ts` + `SpriteStyleToggle.tsx` (mounted in the
> chat page), `CharacterSprite` resolves to the v3 path when 3D is active. The
> notes below are kept for history only — do NOT act on the "plan to resume".

Resume doc for the "upgrade the roster to V3 art, keep the old 2D art, add a
2D/3D toggle" effort. Paused mid-planning; no sprite/toggle code written yet.
Read this top-to-bottom before resuming.

---

## The goal (user's words)

> "upgrade to the v3's — but keep the old renders safe. I'll want a toggle for
> the 2D style and one for the 3D (v3) styling. We'll need to do a rework of the
> 2D ones after for certain characters, but first things first."

So **both 2D and 3D are first-class, permanent sprite styles** (the 2D set will
itself be reworked later), switchable by a toggle. Nothing gets destroyed.

- **2D** = the current live renders in `public/sprites/{char}/` (the flat anime
  style shipping today).
- **3D** = the newer V3 IllustriousXL renders (more rendered/painterly look the
  user calls "3D").

---

## THE ONE BLOCKER — missing V3 expressions

A shippable 3D character needs **base + 15 expression faces + outfits**, all
finalized (bg-removed, faces composited onto the body, canvas-normalized to the
body-neutral dimensions — see the `pick-and-apply` skill). Audit of every V3
location (`regen-3/`, `public/sprites/{char}-regen/`, `regen-others/`):

| Character | V3 base | 15 expressions | V3 outfits (candidates) | Ready? |
|-----------|---------|----------------|-------------------------|--------|
| **Arisu** | ✅ | ✅ **15/15** (`arisu-regen/arisu-v3-face-*`) | ✅ 143 | **Finalize only** |
| **Marin** | ✅ | ✅ **15/15** (`marin-regen/face-*`) | ✅ 36 | **Finalize only** |
| **Ticia** | ✅ | ✅ **15/15** (`ticia-regen/face-*`) | ✅ 21 | **Finalize only** |
| **Merrick** | ✅ | ❌ **0/15** | ✅ 351 | Needs 15 faces (ComfyUI) |
| **Kurisu** | ✅ | ❌ **0/15** | ✅ 143 | Needs 15 faces (ComfyUI) |
| **Suzuka** | ✅ | ⚠️ **2/15** | ✅ 32 | Needs 13 faces (ComfyUI) |

**Bottom line: the only thing missing is 43 expression renders** — Merrick (15),
Kurisu (15), Suzuka (13). Every base and every outfit already exists for all six.
The V3 pass generated bases+outfits for everyone but expressions only for
Arisu/Marin/Ticia.

Expression gen = `denoise 0.58` img2img from each character's V3 base, locked V3
standard, via the **`gen-sprites`** skill. **Requires ComfyUI Desktop at
`localhost:8188`** (was NOT available at handoff time — that's why we stopped).

---

## Plan to resume (ordered)

### A. Build the 2D/3D toggle architecture (pure code — no ComfyUI, do this first)

1. **Keep 2D safe:** do NOT touch `public/sprites/{char}/`. The `pick-and-apply`
   `finalize-sprites.py --promote` writes there by default — it must be pointed
   at the 3D dir instead (see gotchas).
2. **3D lives at `public/sprites/v3/{char}/`** (parallel tree; `/gallery`
   enumerates per-character, so keep it OUT of `public/sprites/{char}/`).
3. **Style setting:** `anime-chatbot-sprite-style` in localStorage, values
   `"2d" | "3d"`. **Default `"2d"`** until a character's V3 set is complete, so
   nothing ever renders missing art.
4. **Style-aware path resolver** — central helper + hook (e.g. `useSpriteStyle()`
   / `spriteBase(char, style)`), replacing direct reads of
   `character.sprite.basePath`. Call sites to update: `CharacterSprite.tsx`,
   `CharacterLineup.tsx`, `OutfitCarousel.tsx`, `src/app/gallery/page.tsx`,
   `src/lib/sprites/expressions.ts` (`getSpritePaths`), and the home CTA avatar +
   away-notification avatars in `src/app/page.tsx` + `AwayNotificationStack.tsx`.
5. **Per-character 3D availability:** a character is 3D-only when a complete V3
   set exists; otherwise it stays 2D (graceful). Decide global-switch vs
   per-character toggle with the user (open question below).
6. **Toggle control:** add to the nav pill / settings (next to `ThemeToggle` /
   `LanguageToggle`).

### B. Finalize the ready 3 (Arisu, Marin, Ticia) — no ComfyUI needed

Per `.claude/skills/pick-and-apply/`:
1. Pick final outfits from the candidate pools (user picks — build the pick
   gallery: `node scripts/build-pick-gallery.mjs <char> <outfits>`). Arisu's
   outfits are already curated in `regen-3/arisu/`; Marin/Ticia need a pick from
   their `-regen` pools.
2. Consolidate base + 15 faces + chosen outfits into one staging dir, renamed to
   the final convention (`body-neutral.png`, `face-{expr}.png`,
   `body-{outfit}.png`). Note Arisu's faces are `arisu-v3-face-{expr}-{seed}.png`
   and need renaming to `face-{expr}.png`.
3. `python .claude/skills/pick-and-apply/scripts/finalize-sprites.py <staging>
   --char <id> --check-only` → then finalize → **promote into
   `public/sprites/v3/{char}/`** (not the default target — see gotchas).
4. Flip those 3 to 3D-available; verify the toggle swaps them live and
   expressions don't size-shift.

### C. Generate the missing 43 expressions (needs ComfyUI) — Merrick, Kurisu, Suzuka

Use `.claude/skills/gen-sprites/` with each character's V3 base as the img2img
source, locked V3 standard (`docs/sprite-prompts.md` is the source of truth).
Always `--dry-run` first. ComfyUI gotcha (from sprite-prompts.md): the runner
often gets killed ~3–4 images in but the renders survive — chunk batches into 4s
and bump to a fresh seed on resume. Then finalize + promote as in B.

---

## Gotchas / rules (do not skip)

- **Keep 2D safe = never overwrite `public/sprites/{char}/`.** The finalize
  script hardcodes that as the promote target. Either add a `--promote-to`
  option to `finalize-sprites.py`, or finalize without `--promote` and copy the
  finalized set into `public/sprites/v3/{char}/` yourself.
- **Never promote a partial expression set after a body change.** Every
  `face-*.png` is composited onto `body-neutral.png`; shipping a new V3 body with
  missing/old faces makes expressions flash wrong art. All 15 faces must exist
  and be finalized against the V3 body. (This is exactly why Merrick/Kurisu/
  Suzuka can't go 3D yet.)
- **`finalize-sprites.py` crashes on this repo's path** (`Kikaku 企画` has
  non-ASCII; Python stdout is cp1252 → `UnicodeEncodeError`). Run it with
  `PYTHONUTF8=1` (or `PYTHONIOENCODING=utf-8`).
- **rembg once** — re-running bg removal on an already-transparent PNG eats the
  lineart. The script guards this; don't bypass.
- **`-regen` dirs are candidate POOLS** (multiple renders per slot), not final
  sets. `regen-3/{char}/` is curated. The staged `marin-regen`/`ticia-regen`
  `body-*`/`face-*` files are cleaner but still have duplicate candidates.
- Google-Drive-synced repo: re-read files from disk before editing.

---

## Reference material

- **Sprite review contact sheets** (generated this session, for picking):
  `C:\Users\G$\Desktop\lovechan-sprite-review\` — `roster-comparison.png`
  (old 2D vs new V3, all 6) + `sheet-{char}.png` per character.
- Sprite standard / per-character prompts + seeds: `docs/sprite-prompts.md`
  (its top retrieval-index table was partly stale re: expressions — corrected
  2026-11-23).
- Skills: `.claude/skills/gen-sprites/` (ComfyUI generation),
  `.claude/skills/pick-and-apply/` (finalize + promote pipeline).
- 16 expressions: neutral (= body-neutral) + happy, thinking, surprised, sad,
  smirk, laugh, angry, flustered, devoted, teasing, sleepy, excited, shy,
  jealous, crying.

---

## Open questions for the user (answer on resume)

1. **Toggle scope:** global 2D/3D switch, or per-character? (Recommend: global
   switch, but a character only offers 3D when its V3 set is complete.)
2. **Default style** once V3 is complete: stay 2D, or flip default to 3D?
3. **Outfit curation** for Marin/Ticia: pick winners from the `-regen` pools, or
   promote the full staged set as-is?

---

## Session state at handoff

- Branch `quick-wins-batch`, working tree clean.
- Commits this session: `6860bc2` (checkpoint: quick-wins-batch WIP +
  **LOVE-CHAN rebrand** + Marin V3 staged) · `d3d37e9` (**Cinematic Hub** home
  rebuild). Neither pushed.
- App renamed **HEXXII → LOVE-CHAN** (display only; storage keys/headers
  unchanged). Home screen rebuilt as the Cinematic Hub; chat page untouched.
- **No sprite files changed, no toggle code written yet** — this effort starts
  fresh from step A.
