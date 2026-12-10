import Anthropic from "@anthropic-ai/sdk";
import { getCharacter } from "@/lib/characters";

// Model-driven memory extraction. A cheap Haiku pass reads the latest exchange
// and returns durable facts/preferences/emotions about the USER plus a one-line
// running summary — replacing the brittle regex extraction for real recall.

const anthropic = process.env.ANTHROPIC_API_KEY
  ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  : null;

const EXTRACT_MODEL = "claude-haiku-4-5";

const VALID_CATEGORIES = new Set([
  "fact",
  "preference",
  "emotion",
  "moment",
  "topic",
  "joke",
]);

interface ExtractedMemory {
  category: string;
  content: string;
}
interface ExtractedSummary {
  text: string;
  mood: string;
  topics: string[];
  emotionalHighlight: string;
}
interface ExtractResult {
  memories: ExtractedMemory[];
  summary: ExtractedSummary | null;
}

const EMPTY: ExtractResult = { memories: [], summary: null };

/** Pull the first JSON object out of a model response (tolerates code fences / prose). */
function parseJsonObject(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

function sanitize(raw: unknown): ExtractResult {
  if (!raw || typeof raw !== "object") return EMPTY;
  const obj = raw as Record<string, unknown>;

  const memories: ExtractedMemory[] = Array.isArray(obj.memories)
    ? obj.memories
        .map((m): ExtractedMemory | null => {
          if (!m || typeof m !== "object") return null;
          const mm = m as Record<string, unknown>;
          const category = String(mm.category ?? "").toLowerCase();
          const content = String(mm.content ?? "").trim();
          if (!VALID_CATEGORIES.has(category) || content.length < 2) return null;
          return { category, content: content.slice(0, 120) };
        })
        .filter((m): m is ExtractedMemory => m !== null)
        .slice(0, 8)
    : [];

  let summary: ExtractedSummary | null = null;
  if (obj.summary && typeof obj.summary === "object") {
    const s = obj.summary as Record<string, unknown>;
    const textVal = String(s.text ?? "").trim();
    if (textVal) {
      summary = {
        text: textVal.slice(0, 300),
        mood: String(s.mood ?? "neutral").trim().slice(0, 30) || "neutral",
        topics: Array.isArray(s.topics)
          ? s.topics.map((t) => String(t).trim()).filter(Boolean).slice(0, 6)
          : [],
        emotionalHighlight: String(s.emotionalHighlight ?? "").trim().slice(0, 160),
      };
    }
  }

  return { memories, summary };
}

export async function POST(req: Request) {
  if (!anthropic) return Response.json(EMPTY);

  try {
    const body = await req.json();
    const characterId: string = body.characterId;
    const messages: Array<{ role: string; content: string }> = Array.isArray(body.messages)
      ? body.messages
      : [];
    if (messages.length === 0) return Response.json(EMPTY);

    const character = getCharacter(characterId);
    const name = character?.name ?? "the character";

    const transcript = messages
      .slice(-8)
      .map((m) => `${m.role === "user" ? "User" : name}: ${m.content}`)
      .join("\n");

    const system = `You extract long-term memory from a conversation between a User and ${name} (an AI companion). Output ONLY valid JSON — no prose, no code fences.

Capture durable things worth remembering about THE USER across future chats: facts (name, job, pets, location, relationships), preferences (likes/dislikes/favorites), emotional states they shared, meaningful moments, running topics, and inside jokes. Ignore anything about ${name}, generic small talk, and one-off trivia with no lasting value.

Also write a single-sentence running summary of THIS conversation from ${name}'s point of view.

Return exactly this shape:
{
  "memories": [
    { "category": "fact|preference|emotion|moment|topic|joke", "content": "<short third-person statement about the user>" }
  ],
  "summary": { "text": "<one sentence>", "mood": "<one word>", "topics": ["<short>"], "emotionalHighlight": "<short phrase or empty string>" }
}

Rules: only include memories genuinely stated or clearly implied by the USER — never invent. Each "content" under 120 characters. Always refer to the user as "They"/"Their" in the statement — capture their name only as "Their name is <name>" and never use their name as the subject anywhere else (write "They have a puppy named Biscuit", not "Alex has a puppy"). If nothing is worth remembering, return "memories": []. Always return a summary.`;

    const resp = await anthropic.messages.create({
      model: EXTRACT_MODEL,
      max_tokens: 700,
      system,
      messages: [{ role: "user", content: `Conversation:\n${transcript}\n\nReturn the JSON now.` }],
    });

    const text = resp.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");

    return Response.json(sanitize(parseJsonObject(text)));
  } catch (err) {
    console.error("[api/memory] extraction failed:", err);
    return Response.json(EMPTY);
  }
}
