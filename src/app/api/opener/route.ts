import Anthropic from "@anthropic-ai/sdk";
import { getCharacter } from "@/lib/characters";

// Proactive opener: she reaches out FIRST when you open the chat. A cheap Haiku
// pass writes one short in-character line that picks up the thread — aware of
// how long you've been away, your relationship depth, the last thing you talked
// about, a few things she remembers, and what she's currently wearing. The chat
// page always has an instant static greeting as fallback, so this never blocks.

const anthropic = process.env.ANTHROPIC_API_KEY
  ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  : null;

const OPENER_MODEL = "claude-haiku-4-5";

const EMPTY = { line: "", expression: "" };

const VALID_EXPRESSIONS = new Set([
  "neutral", "happy", "thinking", "surprised", "sad", "smirk", "laugh", "angry",
  "flustered", "devoted", "teasing", "sleepy", "excited", "shy", "jealous", "crying",
]);

// Telltales that the model described the task instead of speaking in character.
const LEAK_PATTERNS = [
  /\blevel\s*\d+\s*\/\s*10\b/i,
  /\brelationship\b/i,
  /\bopened the chat\b/i,
  /\bunprompted\b/i,
  /\bstage direction\b/i,
  /\bthis should be\b/i,
  /^\s*-\s/m,
];

interface Summary {
  text?: string;
  mood?: string;
  topics?: string[];
  emotionalHighlight?: string;
}

function awayLabel(daysAbsent: number): string {
  if (daysAbsent <= 0) return "a short while ago (same day)";
  if (daysAbsent === 1) return "since yesterday";
  if (daysAbsent < 7) return `${daysAbsent} days`;
  if (daysAbsent < 30) return `about ${Math.round(daysAbsent / 7)} week(s)`;
  return "a long time";
}

/**
 * Parse a chat-style reply (`[expression]\n dialogue`) into the spoken line plus
 * the expression tag, mirroring how the live chat consumes a turn. Returns an
 * empty line if the model leaked task/analysis text instead of speaking.
 */
function parseReply(raw: string): { line: string; expression: string } {
  let s = raw.trim();
  // Pull the leading [expression] tag (her system prompt requires one).
  let expression = "";
  const tag = s.match(/^\s*\[([a-z]+)\]/i);
  if (tag) {
    const e = tag[1].toLowerCase();
    if (VALID_EXPRESSIONS.has(e)) expression = e;
    s = s.slice(tag[0].length);
  }
  // Collapse internal newlines (the VN re-splits by sentence).
  s = s.replace(/\s*\n+\s*/g, " ").trim();
  // Drop leading/trailing asterisk "*action*" blocks and unwrap a quoted line.
  s = s.replace(/^\s*\*[^*]*\*\s*/, "").replace(/\s*\*[^*]*\*\s*$/, "");
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  s = s.slice(0, 320).trim();
  // Guard: if it reads like leaked instructions, discard so the caller falls back.
  if (LEAK_PATTERNS.some((re) => re.test(s))) return { line: "", expression: "" };
  return { line: s, expression };
}

export async function POST(req: Request) {
  if (!anthropic) return Response.json(EMPTY);

  try {
    const body = await req.json();
    const characterId: string = body.characterId;
    const character = getCharacter(characterId);
    if (!character) return Response.json(EMPTY);

    const name = character.name;
    const daysAbsent: number = Number(body.daysAbsent) || 0;
    const level: number = Number(body.level) || 1;
    const title: string = typeof body.title === "string" ? body.title : "";
    const streak: number = Number(body.streak) || 0;
    const outfit: string =
      typeof body.outfit === "string" && body.outfit && body.outfit !== "default"
        ? body.outfit.replace(/-/g, " ")
        : "your usual look";
    const userName: string | null =
      typeof body.userName === "string" && body.userName.trim()
        ? body.userName.trim()
        : null;
    const summary: Summary | null =
      body.lastSummary && typeof body.lastSummary === "object" ? body.lastSummary : null;
    const topMemories: string[] = Array.isArray(body.topMemories)
      ? body.topMemories.map((m: unknown) => String(m)).filter(Boolean).slice(0, 5)
      : [];

    const who = userName ?? "the person you talk with";
    const bits: string[] = [];
    if (summary?.text) {
      bits.push(
        `The last time you two talked: ${summary.text}${
          summary.mood ? ` (the mood was ${summary.mood})` : ""
        }${summary.emotionalHighlight ? ` — ${summary.emotionalHighlight}` : ""}.`
      );
    }
    if (topMemories.length) {
      bits.push(`Things you remember about them: ${topMemories.join("; ")}.`);
    }
    if (outfit !== "your usual look") {
      bits.push(`You happen to be wearing ${outfit} right now.`);
    }
    bits.push(
      `Where you stand: level ${level}/10${
        title ? `, you quietly think of them as "${title}"` : ""
      }, ${streak}-day streak.`
    );

    // Deliver the context as an in-world stage cue in the user turn, so she
    // behaves exactly as she does in a normal chat (persona + [expression] tag),
    // instead of being handed a form to fill — which made her leak analysis.
    const cue = `(Scene: ${who} just reopened the chat after being away ${awayLabel(
      daysAbsent
    )}, and you've quietly been thinking about them. Reach out FIRST — before they say anything. Say the very first one or two sentences you'd actually say to them out loud, warm and specific to the two of you. ${bits.join(
      " "
    )})`;

    const resp = await anthropic.messages.create({
      model: OPENER_MODEL,
      max_tokens: 150,
      temperature: 0.9,
      system: character.systemPrompt,
      messages: [{ role: "user", content: cue }],
    });

    const text = resp.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");

    return Response.json(parseReply(text));
  } catch (err) {
    console.error("[api/opener] generation failed:", err);
    return Response.json(EMPTY);
  }
}
