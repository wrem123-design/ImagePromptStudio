import type { ResponseMode } from "./types";

export interface NormalizedResponseSettings {
  responseMode: ResponseMode;
  analysisMode: boolean;
}

export function normalizeResponseSettings(
  responseMode: unknown,
  analysisMode: unknown,
): NormalizedResponseSettings {
  if (responseMode === "natural") {
    return { responseMode: "helena", analysisMode: false };
  }
  if (responseMode === "structured") {
    return { responseMode: "super-ooc", analysisMode: true };
  }
  return {
    responseMode: responseMode === "helena" ? "helena" : "super-ooc",
    analysisMode: typeof analysisMode === "boolean" ? analysisMode : false,
  };
}
