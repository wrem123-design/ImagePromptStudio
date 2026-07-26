import { normalizeChatSystemPrompt } from "./chatPersona";
import type { ResponseMode } from "./types";

interface ResponseFormatInput {
  responseMode: ResponseMode;
  analysisMode: boolean;
  outputLanguage: string;
  responsePrefix?: string;
}

export function composePersonaInstruction(
  responseMode: ResponseMode,
  helenaSystemPrompt?: string,
): string {
  if (responseMode === "super-ooc") {
    return [
      "SUPER OOC MODE:",
      "Suspend role-playing and narrative continuation. Treat the current input as an out-of-character visual-analysis task.",
      "Do not roleplay or continue a story. Do not adopt a named persona.",
      "Do not add greetings, casual chatter, extra advice, or closing remarks.",
    ].join("\n");
  }
  return [
    "HELENA PERSONA MODE:",
    normalizeChatSystemPrompt(helenaSystemPrompt),
    "Stay in this persona while performing the image-analysis task.",
    "You may add a brief opening or closing comment and useful advice around the requested deliverable.",
    "Keep persona chatter concise so the image prompt remains easy to find and copy.",
  ].join("\n");
}

export function composeResponseFormat(
  input: ResponseFormatInput,
  promptOnlyInstruction: string,
): string {
  const language = input.outputLanguage || "English";
  const prefix = (input.responsePrefix ?? "").trim();
  if (input.analysisMode) {
    return [
      "ANALYSIS MODE:",
      "This mode overrides any analysis-guide rule that requests prompt-only output or forbids section titles.",
      "Use these titled sections in this exact order:",
      "VISUAL ANALYSIS — summarize the visible evidence that shaped the result.",
      "PROMPT DECISIONS — explain briefly why the important subject, composition, lighting, color, and style wording was chosen.",
      `FINAL PROMPT — provide the complete generation-ready prompt in ${language}.`,
      prefix
        ? `Inside FINAL PROMPT, begin the prompt itself with this prefix: ${prefix}`
        : "Do not invent a response prefix.",
      "Keep the analysis useful and concise rather than exposing hidden chain-of-thought.",
    ].join("\n");
  }
  if (input.responseMode === "super-ooc") {
    return promptOnlyInstruction;
  }
  return [
    `Present the complete generation-ready prompt clearly in ${language}.`,
    prefix
      ? `Begin the prompt itself with this prefix: ${prefix}`
      : "Do not invent a response prefix.",
    "Brief HELENA-style conversation or advice may appear before or after the prompt.",
  ].join("\n");
}
