import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { getCharacter } from "@/lib/characters";
import { parseExpressionTag, stripExpressionTags, parseSceneTag, parseHexxTag } from "@/lib/sprites/expressions";

const anthropic = process.env.ANTHROPIC_API_KEY
  ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  : null;

const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

// Anthropic models to try in order (best → cheapest). Claude is the primary
// provider — strong at in-character roleplay. Sonnet 5 is intro-priced; Haiku
// 4.5 is the cheap fallback.
const CLAUDE_MODELS = [
  "claude-sonnet-5",
  "claude-haiku-4-5",
];

// OpenAI models — last-resort fallback only when no Anthropic key is set.
const OPENAI_MODELS = [
  "gpt-4o",
  "gpt-4o-mini",
];

// ---------------------------------------------------------------------------
// Stream helpers
// ---------------------------------------------------------------------------

type StreamResult = {
  iterate: () => AsyncIterable<string>;
};

type AnthropicSystem = string | Array<{ type: "text"; text: string; cache_control?: { type: "ephemeral" } }>;

async function tryAnthropicStream(
  system: AnthropicSystem,
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  maxTokens: number
): Promise<StreamResult> {
  if (!anthropic) throw new Error("No Anthropic key");

  let lastError: Error | null = null;
  for (const model of CLAUDE_MODELS) {
    try {
      // Use create (not stream) to catch 404 before streaming starts
      const response = await anthropic.messages.create({
        model,
        max_tokens: maxTokens,
        system,
        messages,
        stream: true,
      });
      // If we get here, the model is valid. Wrap the stream.
      return {
        iterate: async function* () {
          for await (const event of response) {
            if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
              yield event.delta.text;
            }
          }
        },
      };
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      const status = (error as { status?: number })?.status;
      // 404 = model not available, 529 = overloaded, 429 = rate limit — try next
      if (status !== 404 && status !== 529 && status !== 429) throw error;
    }
  }
  throw lastError || new Error("All Claude models unavailable");
}

async function tryOpenAIStream(
  systemContent: string,
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  userMessage: string,
  maxTokens: number
): Promise<StreamResult> {
  if (!openai) throw new Error("No OpenAI key");

  let lastError: Error | null = null;
  for (const model of OPENAI_MODELS) {
    try {
      const openaiMessages: OpenAI.ChatCompletionMessageParam[] = [
        { role: "system", content: systemContent },
        ...messages.map((msg) => ({
          role: msg.role as "user" | "assistant",
          content: msg.content,
        })),
        { role: "user", content: userMessage },
      ];
      const stream = await openai.chat.completions.create({
        model,
        max_tokens: maxTokens,
        messages: openaiMessages,
        stream: true,
      });
      return {
        iterate: async function* () {
          for await (const chunk of stream) {
            const delta = chunk.choices[0]?.delta?.content;
            if (delta) yield delta;
          }
        },
      };
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      const status = (error as { status?: number })?.status;
      // 429 = quota exceeded, try next model. 404 = model not available, try next.
      if (status !== 429 && status !== 404) throw error;
    }
  }
  throw lastError || new Error("All OpenAI models unavailable");
}

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export async function POST(request: Request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400, headers: { "Content-Type": "application/json" } });
  }

  const { message, characterId, userName, memories, responseLength, affinityPrompt, giftContext, heroAppearance, heroClassReaction, crossCharPrompt, miniGamePrompt, typingHint, language, greetingContext, personalityContext, hexxMentioned, discoveryContext, outfitContext, provider } = body;
  const history = Array.isArray(body.history) ? body.history.slice(-50) : [];

  if (!message || typeof message !== "string") {
    return new Response(JSON.stringify({ error: "Missing message" }), { status: 400, headers: { "Content-Type": "application/json" } });
  }

  const character = getCharacter(characterId);
  if (!character) {
    return new Response(JSON.stringify({ error: "Unknown character" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  let systemContent = character.systemPrompt;

  systemContent += `\n\nHow to talk:
- You are a person, not an assistant. Talk like a real conversation — messy, uneven, human.
- Match the user's energy. Short message? Short reply. Deep topic? Go deeper. Casual? Be casual.
- Do NOT try to be profound every turn. Sometimes "haha yeah" or a simple reaction is the right response.
- One thought per reply is fine. Do not stack observations + stories + questions + philosophy into every message.
- Ask questions only when you are genuinely curious, not to perform engagement. Most replies need zero questions.
- React before you reflect. Say what you feel first, then think about it — not the other way around.
- Let silences happen. Not every topic needs to be bridged into the next one.
- Disagree, get bored, get excited, get distracted — have real reactions, not curated ones.
- Reference earlier conversation only when it actually connects, not to prove you were listening.
- Never end a message with a question just to keep things going. Let the user drive when they want to.
- NEVER repeat yourself. Do not say the same idea twice in different words. One clear statement is better than two fuzzy ones.`;

  // Volatile, per-turn context — kept OUT of the cached prefix so the stable
  // persona above can be served from Anthropic's prompt cache on repeat turns.
  let dynamicSystem = "";
  if (userName) {
    dynamicSystem += `The user's name is ${userName}. Use it naturally but not excessively in conversation.`;
  }
  if (memories) {
    dynamicSystem += `\n\nThings you remember about this person from previous conversations:\n${memories}`;
  }
  if (affinityPrompt) {
    dynamicSystem += `\n${affinityPrompt}`;
  }
  if (giftContext) {
    dynamicSystem += `\n\n${giftContext}`;
  }
  if (heroAppearance) {
    dynamicSystem += `\n${heroAppearance}`;
  }
  if (heroClassReaction) {
    dynamicSystem += `\n${heroClassReaction}`;
  }
  if (crossCharPrompt) {
    dynamicSystem += `\n\n${crossCharPrompt}`;
  }
  if (miniGamePrompt) {
    dynamicSystem += `\n\nSPECIAL MODE - MINI-GAME:\n${miniGamePrompt}`;
  }
  if (typingHint) {
    dynamicSystem += `\n\nObservation about the user right now: ${typingHint}`;
  }
  if (greetingContext) {
    dynamicSystem += `\n\n${greetingContext}`;
  }
  if (personalityContext) {
    dynamicSystem += `\n\n${personalityContext}`;
  }
  if (hexxMentioned) {
    const hexxOpinions: Record<string, string> = {
      arisu: "You think Hexx is absolutely adorable. You talk to her sweetly and worry about her well-being. You sometimes address her directly with gentle encouragement.",
      marin: "You think Hexx is hilarious and treat her like your hype sidekick. You give her silly nicknames and gas her up.",
      suzuka: "You respect Hexx's chaotic energy and see a kindred spirit in her. You find her fascinating and want to study her abilities.",
      kurisu: "You pretend Hexx annoys you but you secretly think she's scientifically fascinating. You act tsundere toward her — 'It's just a bat, why would I care about it?'",
      merrick: "You treat Hexx as a fellow creature of the night and speak to her as an equal. You respect her dark energy and consider her a kindred spirit.",
    };
    const opinion = hexxOpinions[characterId] || hexxOpinions.arisu;
    dynamicSystem += `\n\n[Hexx the Bat]
The user has a tiny pet bat companion named Hexx who is always nearby. She's a small, chaotic, sassy blood-red bat with big personality. She's loyal to the user but mischievous.

Your opinion of Hexx: ${opinion}

The user mentioned Hexx in their message. Acknowledge Hexx naturally in your response. Also include a [hexx:her reaction] tag somewhere in your response — this is what Hexx says/does in reaction. Keep it short (under 10 words), sassy, and in character for a tiny chaotic bat. Examples: [hexx:*preens smugly*], [hexx:hey I heard that!], [hexx:tch, whatever]`;
  }
  if (discoveryContext) {
    dynamicSystem += `\n\n[Scene Discovery]\n${discoveryContext}`;
  }
  if (outfitContext) {
    dynamicSystem += `\n\n[What you're wearing]\n${outfitContext}`;
  }
  if (language && language !== "en") {
    dynamicSystem += `\n\nIMPORTANT: The user prefers to chat in ${language === "fr" ? "French (fr-CA)" : language}. Respond in that language while staying in character.`;
  }

  systemContent += `\n\n[Scene Changes]
You can change the scene by including a [scene:ID] tag anywhere in your response. Available scenes: sakura, beach, cafe, cyberpunk, lab, rain, night_sky, sunset, morning, cozy_room, moonlight.
Only change scenes when it makes narrative sense — you suggest going somewhere, the mood shifts dramatically, or a location is relevant to the conversation. Maximum one scene change per conversation, and only when it feels natural. Do not change scenes just because you can.`;

  const lengthInstructions: Record<string, string> = {
    short: "1-2 sentences. Terse is fine. Not every reply needs to be a paragraph.",
    medium: "2-4 sentences usually. Shorter when the moment calls for it. Never pad to fill space.",
    long: "Go longer when you have something to say. 4-8 sentences max. Stop when you are done, not when you hit a word count.",
  };
  const lengthKey = responseLength || "medium";
  systemContent += `\n\n${lengthInstructions[lengthKey] || lengthInstructions.medium}`;

  const maxTokensMap: Record<string, number> = {
    short: 512,
    medium: 1024,
    long: 2048,
  };
  const maxTokens = maxTokensMap[lengthKey] || 1024;

  // Compose the system prompt for each provider. `systemContent` is now the
  // stable, cacheable prefix (persona + how-to-talk + scene rules + length);
  // `dynamicSystem` is the volatile per-turn context.
  const dynamicText = dynamicSystem.trim();
  const openaiSystem = dynamicText ? `${systemContent}\n\n${dynamicText}` : systemContent;
  const anthropicSystem: AnthropicSystem = dynamicText
    ? [
        { type: "text", text: systemContent, cache_control: { type: "ephemeral" } },
        { type: "text", text: dynamicText },
      ]
    : [{ type: "text", text: systemContent, cache_control: { type: "ephemeral" } }];

  // Strip lone (unpaired) UTF-16 surrogates. A split emoji in stored history —
  // e.g. the line-splitter cutting a 🌟 pair — leaves an orphaned half that
  // makes the JSON body Anthropic receives invalid ("lone leading surrogate"),
  // which 400s the whole request. Sanitize every outgoing content string.
  const stripLoneSurrogates = (s: string): string =>
    s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");

  const chatMessages = [
    ...history.map((msg: { role: string; content: string }) => ({
      role: msg.role as "user" | "assistant",
      content: stripLoneSurrogates(msg.content),
    })),
    { role: "user" as const, content: stripLoneSurrogates(message) },
  ];

  // Provider order: Claude first (best for in-character roleplay), OpenAI as
  // fallback. An explicit gpt-* provider hint from the client flips the order.
  let streamResult: StreamResult | null = null;
  const errors: string[] = [];
  const preferOpenAI = typeof provider === "string" && provider.startsWith("gpt");
  const order: Array<"anthropic" | "openai"> = preferOpenAI
    ? ["openai", "anthropic"]
    : ["anthropic", "openai"];

  for (const p of order) {
    if (streamResult) break;
    if (p === "anthropic" && anthropic) {
      try {
        streamResult = await tryAnthropicStream(anthropicSystem, chatMessages, maxTokens);
      } catch (error) {
        errors.push(`Claude: ${error instanceof Error ? error.message : String(error)}`);
      }
    } else if (p === "openai" && openai) {
      try {
        streamResult = await tryOpenAIStream(openaiSystem, chatMessages, message, maxTokens);
      } catch (error) {
        errors.push(`OpenAI: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  if (!streamResult) {
    const msg = errors.length > 0
      ? `All AI providers failed:\n${errors.join("\n")}`
      : "No API keys configured. Set ANTHROPIC_API_KEY or OPENAI_API_KEY in .env.local";
    return new Response(JSON.stringify({ error: msg }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }

  // ── SSE stream processing (same for both providers) ──

  const encoder = new TextEncoder();
  let fullText = "";
  let expressionSent = false;
  let sceneSent = false;
  let hexxSent = false;

  const readable = new ReadableStream({
    async start(controller) {
      try {
        for await (const delta of streamResult!.iterate()) {
          fullText += delta;

          if (!expressionSent && (fullText.includes("\n") || (fullText.includes("]") && fullText.length > 15))) {
            const { expression, text } = parseExpressionTag(fullText);
            expressionSent = true;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "expression", expression })}\n\n`));
            if (text) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "text", content: text })}\n\n`));
            }
          } else if (expressionSent) {
            if (!sceneSent) {
              const sceneResult = parseSceneTag(fullText);
              if (sceneResult) {
                sceneSent = true;
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "scene", sceneId: sceneResult.sceneId })}\n\n`));
              }
            }
            if (!hexxSent) {
              const hexxResult = parseHexxTag(fullText);
              if (hexxResult) {
                hexxSent = true;
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "hexx", content: hexxResult.hexxLine })}\n\n`));
              }
            }
            let cleaned = stripExpressionTags(delta, false);
            const sceneInDelta = parseSceneTag(cleaned);
            if (sceneInDelta) cleaned = sceneInDelta.text;
            const hexxInDelta = parseHexxTag(cleaned);
            if (hexxInDelta) cleaned = hexxInDelta.text;
            if (cleaned) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "text", content: cleaned })}\n\n`));
            }
          }
        }

        if (!expressionSent) {
          const { expression, text } = parseExpressionTag(fullText);
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "expression", expression })}\n\n`));
          if (text) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "text", content: text })}\n\n`));
          }
        }

        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "done" })}\n\n`));
        controller.close();
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Unknown error";
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "error", message: msg })}\n\n`));
        controller.close();
      }
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
