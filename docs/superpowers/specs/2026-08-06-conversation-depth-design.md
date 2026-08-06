# HEXXII Conversation Depth — Design

**Date:** 2026-08-06
**Status:** Approved (design)
**Scope:** Chat generation only — model routing (`/api/chat`), the shared "How to
talk" instruction block, and per-character persona prompts. No UI, save-system,
or memory-engine changes.

## Goal

Make conversations with all six characters **deeper and more layered** across
three dimensions the user selected:

1. **Emotional & psychological** — inner lives, vulnerabilities, contradictions,
   shifting moods; conversations that feel emotionally real and evolving.
2. **Intellectual & substantive** — genuine engagement with ideas, opinions, and
   pushback; real back-and-forth, not just light banter and reactions.
3. **Continuity & callbacks** — weaving in past conversation and remembered facts
   so the relationship visibly builds over time.

**Delivery model: "raise the ceiling."** Keep matching the user's energy — casual
stays casual — but when a real topic or feeling comes up, go **much** deeper than
the current system allows. Depth appears when it is earned, not on every turn.

## Problem

Two forces currently cap depth:

- **Model.** Chat runs on GPT-4o (OpenAI is tried first; Anthropic is an unused
  fallback). Claude's models are markedly stronger at emotional nuance, layered
  in-character voice, and substantive engagement.
- **Prompt.** The shared "How to talk" block in `src/app/api/chat/route.ts`
  actively suppresses depth ("Do NOT try to be profound every turn", "One thought
  per reply is fine", "Most replies need zero questions"). It was tuned to avoid
  over-eager-AI behavior, but it also holds conversations shallow. Claude follows
  instructions *more literally* than GPT-4o, so these lines would suppress depth
  even harder if left unchanged.

## Non-Goals (YAGNI)

- No changes to the memory engine (`src/lib/memory.ts`), affinity, mood, or diary
  systems. Continuity rides on the memory string already injected into the prompt
  plus new prompt guidance on how to use it.
- No new "depth mode" toggle or UI. Depth is behavioral, driven by the prompt.
- No adaptive-thinking / reasoning tokens for now (see Model Configuration).

## Design

### 1. Model routing (`src/app/api/chat/route.ts`)

- **Make Claude primary.** Try Anthropic first, fall back to OpenAI. Today the
  order is OpenAI → Anthropic; reverse it. The OpenAI path stays intact as the
  automatic fallback so a missing/failing Anthropic key never breaks chat.
- **Update the Claude model list** to `["claude-sonnet-5", "claude-haiku-4-5"]`.
  The current list includes `claude-3-5-haiku-20241022`, which is **retired** and
  404s; remove it. Order is newest/strongest → cheaper fallback, matching the
  existing 404/429/529 retry logic.
- **Model configuration:** pass `thinking: { type: "disabled" }` on the Anthropic
  call. Sonnet 5 enables adaptive thinking by default, which adds a 1–3s pause
  before the first token — bad for the VN typewriter + first-token expression tag.
  Sonnet 5's non-thinking quality already exceeds GPT-4o for this use case. Do
  **not** set `temperature`/`top_p`/`top_k` (Sonnet 5 rejects non-default sampling
  params with a 400; the route already omits them).
- **Unchanged:** the SSE stream processing, expression/scene/hexx tag parsing, the
  `max_tokens` map (512/1024/2048 for short/medium/long — fine with thinking off),
  and all context injection (memories, affinity, gifts, hero, etc.).

Cost note: Sonnet 5 is $3/$15 per 1M tokens ($2/$10 introductory through
2026-08-31) — comparable to GPT-4o. Local, single-user; no budget concern.

### 2. Shared "How to talk" rewrite (`route.ts`)

Rewrite the shared instruction block appended to every character's system prompt.

**Keep** (the natural, anti-AI-slop core): you are a person not an assistant; match
the user's energy (short↔short); real uneven human reactions; no performative
engagement; never repeat yourself; don't end every message with a question; no
emojis.

**Change** (raise the ceiling): replace the depth-suppressing lines with guidance
to go deep *when the moment invites it* — when the user opens a real topic or
feeling, follow the thread instead of deflecting; hold and voice a genuine
opinion; let real emotion and vulnerability show; engage substantively with ideas
and disagree when you actually disagree; and weave in earlier conversation or
remembered details when they genuinely deepen the moment (not to prove you were
listening). The casual-stays-casual rule remains explicit so light moments don't
turn heavy or performative.

### 3. Per-character depth layer (`src/lib/characters/*.ts`)

Add a short **emotional-core block** to each of the six characters' `systemPrompt`
so depth is *hers*, not a generic "deep mode." Each block covers, in that
character's voice and consistent with her existing persona:

- her inner life and what she genuinely cares about;
- *how she specifically goes deep* (e.g. Arisu quiet and grounding; Kurisu through
  ideas and reluctant honesty; Ticia gothic gravitas; Suzuka chaotic-but-sharp);
- her intellectual interests / what lights her up;
- her real vulnerabilities and contradictions.

Characters: arisu, marin, suzuka, kurisu, merrick, ticia. Each block is additive —
inserted into the existing `systemPrompt` string, before the mandatory
expression-tag instructions (which must stay last so the tag rule is prominent).

### 4. Documentation

Fix the two now-stale notes in `anime-chatbot/CLAUDE.md`: "Chat API uses OpenAI
only" and "`@anthropic-ai/sdk` ... unused". Both become inaccurate once Claude is
primary.

## Testing

- **Unit (`__tests__/`):** the streaming provider order — Anthropic attempted
  first, OpenAI used as fallback when Anthropic is unavailable; the Claude model
  list no longer contains the retired ID; the Anthropic call includes
  `thinking: { type: "disabled" }`. Mock the SDK clients; assert call order and
  params. Confirm existing chat tests (`api.test.ts`, expression parsing) pass.
- **Manual acceptance (end-to-end, running app):** with `ANTHROPIC_API_KEY` set,
  hold a real conversation with 2–3 characters. Confirm: (a) responses are
  noticeably deeper and layered when a real topic is raised, yet still casual on
  casual turns; (b) each character's depth reads as *her*, not uniform; (c)
  expression tags still parse and the sprite updates; (d) first token arrives
  promptly (no thinking pause); (e) killing the Anthropic key falls back to OpenAI
  cleanly.

## Rollback

Revert is low-risk: the change is provider ordering + prompt text. Flipping the
provider order back and restoring the old "How to talk" block returns exact prior
behavior. Per-character blocks are additive and independently removable.
