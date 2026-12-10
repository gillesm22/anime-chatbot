import type { ChatState, ChatMessage } from "./types";
import type { Expression } from "@/lib/characters/types";

type ChatAction =
  | { type: "SEND_MESSAGE"; payload: { content: string } }
  | { type: "RECEIVE_RESPONSE"; payload: { content: string; expression: Expression } }
  | { type: "STREAM_LINES"; payload: { lines: string[]; expression: Expression } }
  | { type: "FINALIZE_STREAM"; payload: { content: string; expression: Expression; lines: string[] } }
  | { type: "LINE_TYPED" }
  | { type: "ADVANCE_LINE" }
  | { type: "TOGGLE_AUTO_ADVANCE" }
  | { type: "LOAD_HISTORY"; payload: { messages: ChatMessage[] } }
  | { type: "SET_EXPRESSION"; payload: { expression: Expression } };

export type { ChatAction };

export function splitIntoLines(text: string): string[] {
  // First split on actual newlines the AI might have used
  const paragraphs = text.split(/\n+/).filter((p) => p.trim());
  if (paragraphs.length > 1) {
    return paragraphs.map((p) => p.trim());
  }

  // Split on sentence boundaries: . ! ? followed by a space and uppercase or end
  const sentences: string[] = [];
  const regex = /[^.!?]*[.!?]+(?:\s+|$)/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    sentences.push(match[0]);
  }
  // Catch any trailing text without punctuation
  const matched = sentences.join("");
  if (matched.length < text.length) {
    const remainder = text.slice(matched.length).trim();
    if (remainder) sentences.push(remainder);
  }

  if (sentences.length === 0) return [text];

  // Group into lines of ~2 sentences each
  const lines: string[] = [];
  let current = "";
  let count = 0;

  for (const sentence of sentences) {
    current += sentence;
    count++;
    if (count >= 2) {
      lines.push(current.trim());
      current = "";
      count = 0;
    }
  }
  if (current.trim()) {
    lines.push(current.trim());
  }
  return lines.length > 0 ? lines : [text];
}

function makeId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "SEND_MESSAGE": {
      const message: ChatMessage = {
        id: makeId(),
        role: "user",
        content: action.payload.content,
        timestamp: Date.now(),
      };
      return {
        ...state,
        messages: [...state.messages, message],
        phase: "waiting",
        currentExpression: "thinking",
        isStreaming: true,
      };
    }

    case "RECEIVE_RESPONSE": {
      const lines = splitIntoLines(action.payload.content);
      const message: ChatMessage = {
        id: makeId(),
        role: "assistant",
        content: action.payload.content,
        expression: action.payload.expression,
        timestamp: Date.now(),
      };
      return {
        ...state,
        messages: [...state.messages, message],
        phase: "speaking",
        currentExpression: action.payload.expression,
        currentLines: lines,
        currentLineIndex: 0,
        isTyping: true,
        isStreaming: false,
      };
    }

    case "STREAM_LINES": {
      // Progressive reveal: enter "speaking" as soon as the first line is ready,
      // then keep extending currentLines while the rest streams in. The reader's
      // position (currentLineIndex) is preserved across updates, and the message
      // itself is only added to history on FINALIZE_STREAM.
      const startingToSpeak = state.phase !== "speaking";
      return {
        ...state,
        phase: "speaking",
        isStreaming: true,
        currentExpression: action.payload.expression,
        currentLines: action.payload.lines,
        currentLineIndex: startingToSpeak ? 0 : state.currentLineIndex,
        isTyping: startingToSpeak ? true : state.isTyping,
      };
    }

    case "FINALIZE_STREAM": {
      const message: ChatMessage = {
        id: makeId(),
        role: "assistant",
        content: action.payload.content,
        expression: action.payload.expression,
        timestamp: Date.now(),
      };
      const lines = action.payload.lines.length > 0 ? action.payload.lines : [action.payload.content];
      // If streaming already started speaking, keep the reader where they are and
      // just make sure the full line set is present. Otherwise (a short reply that
      // arrived whole, or a fallback) behave like a fresh RECEIVE_RESPONSE.
      const alreadySpeaking = state.phase === "speaking";
      return {
        ...state,
        messages: [...state.messages, message],
        phase: "speaking",
        isStreaming: false,
        currentExpression: action.payload.expression,
        currentLines: lines,
        currentLineIndex: alreadySpeaking
          ? Math.min(state.currentLineIndex, lines.length - 1)
          : 0,
        isTyping: alreadySpeaking ? state.isTyping : true,
      };
    }

    case "LINE_TYPED":
      return { ...state, isTyping: false };

    case "ADVANCE_LINE": {
      const nextIndex = state.currentLineIndex + 1;
      if (nextIndex >= state.currentLines.length) {
        // More lines are still streaming in — hold on the last line rather than
        // ending the turn prematurely. The next STREAM_LINES makes them advanceable.
        if (state.isStreaming) {
          return { ...state, isTyping: false };
        }
        return {
          ...state,
          phase: "idle",
          isStreaming: false,
          currentLines: [],
          currentLineIndex: 0,
          isTyping: false,
        };
      }
      return {
        ...state,
        currentLineIndex: nextIndex,
        isTyping: true,
      };
    }

    case "TOGGLE_AUTO_ADVANCE":
      return { ...state, autoAdvance: !state.autoAdvance };

    case "LOAD_HISTORY":
      return {
        ...state,
        messages: action.payload.messages,
        phase: "idle",
        historyLoaded: true,
      };

    case "SET_EXPRESSION":
      return { ...state, currentExpression: action.payload.expression };

    default:
      return state;
  }
}
