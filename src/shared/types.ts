export type ProviderKind =
  "openai-compatible" | "anthropic" | "gemini" | "vertex" | "cerebras";

export type ThemePreset = "darkroom" | "ivory" | "cobalt" | "ember";

/** UI text/layout scale percent. 100 is default; four larger steps. */
export type UiScale = 100 | 125 | 150 | 175 | 200;

export type ResponseMode = "super-ooc" | "helena";

export type ExpressionLevel = 0 | 1 | 2 | 3;

export interface RuleSlot {
  id: string;
  title: string;
  content: string;
  enabled: boolean;
}

export interface AnalysisPreset {
  id: string;
  title: string;
  guide: string;
  /** Neutral formatting prefix for the final answer, e.g. "English prompt:". */
  responsePrefix?: string;
}

export interface ProviderProfile {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  model: string;
  apiKeyConfigured: boolean;
  serviceAccountConfigured: boolean;
  projectId: string;
  location: string;
  temperature: number;
  maxTokens: number;
}

export interface ProviderProfileInput extends Omit<
  ProviderProfile,
  "apiKeyConfigured" | "serviceAccountConfigured"
> {
  apiKey?: string;
  serviceAccountJson?: string;
  keepExistingApiKey?: boolean;
  keepExistingServiceAccount?: boolean;
}

export interface StudioSettings {
  theme: ThemePreset;
  uiScale: UiScale;
  analysisPresets: AnalysisPreset[];
  activeAnalysisPresetId: string;
  responseMode: ResponseMode;
  analysisMode: boolean;
  expressionLevel: ExpressionLevel;
  outputLanguage: string;
  activeProviderId: string;
  chatSystemPrompt: string;
  providers: ProviderProfile[];
}

export interface GenerationAttachment {
  name: string;
  mimeType: string;
  data: Uint8Array;
}

export interface GenerationRequest {
  providerId: string;
  instruction: string;
  attachments: GenerationAttachment[];
  promptComposition: {
    analysisGuide: string;
    responseMode: ResponseMode;
    analysisMode?: boolean;
    expressionLevel: ExpressionLevel;
    outputLanguage: string;
    responsePrefix?: string;
    helenaSystemPrompt?: string;
  };
}

export interface GenerationResult {
  text: string;
  model: string;
  providerName: string;
}

export type ChatRole = "user" | "assistant";

/** Request inputs confirmed by the main process for one CHAT answer. */
export interface ChatResponseContext {
  attachmentCount: number;
  sessionRuleCharacters: number;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
  /** Present on assistant replies after a successful provider request. */
  requestContext?: ChatResponseContext;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  /** Additional system rules applied only to this saved conversation. */
  systemPrompt?: string;
  /** Approximate previous-message token budget; absent only in legacy data. */
  contextTokenBudget?: number;
  messages: ChatMessage[];
}

export interface ChatRequest {
  providerId: string;
  systemPrompt?: string;
  /** Additional system rules belonging to the active saved conversation. */
  sessionSystemPrompt?: string;
  /** App-wide cumulative unlock stage selected in studio settings. */
  expressionLevel?: ExpressionLevel;
  messages: ChatMessage[];
  /** Images attached to the final user turn for this request. */
  attachments?: GenerationAttachment[];
}

export interface GalleryRecord {
  id: string;
  createdAt: string;
  prompt: string;
  instruction: string;
  imageUrl: string;
  imageName: string;
  providerName: string;
  model: string;
}

export interface CreateGalleryRecordInput {
  prompt: string;
  instruction: string;
  image: GenerationAttachment;
  providerName: string;
  model: string;
}

export interface ReanalyzeGalleryRequest {
  recordId: string;
  instruction: string;
  providerId: string;
  promptComposition: GenerationRequest["promptComposition"];
}

export interface ModelListResult {
  models: string[];
}

export interface StudioRuntimeInfo {
  chatRequestVersion: number;
}

export interface StudioApi {
  /** Optional so a hot-reloaded renderer can detect an older preload safely. */
  getRuntimeInfo?(): Promise<StudioRuntimeInfo>;
  getSettings(): Promise<StudioSettings>;
  saveSettings(settings: StudioSettings): Promise<StudioSettings>;
  saveProvider(profile: ProviderProfileInput): Promise<StudioSettings>;
  deleteProvider(providerId: string): Promise<StudioSettings>;
  listModels(providerId: string): Promise<ModelListResult>;
  generate(request: GenerationRequest): Promise<GenerationResult>;
  chat(request: ChatRequest): Promise<GenerationResult>;
  listChatSessions(): Promise<ChatSession[]>;
  saveChatSession(session: ChatSession): Promise<ChatSession[]>;
  deleteChatSession(sessionId: string): Promise<ChatSession[]>;
  listGallery(): Promise<GalleryRecord[]>;
  createGalleryRecord(input: CreateGalleryRecordInput): Promise<GalleryRecord>;
  reanalyzeGalleryRecord(
    request: ReanalyzeGalleryRequest,
  ): Promise<GalleryRecord>;
  deleteGalleryRecord(recordId: string): Promise<GalleryRecord[]>;
}
