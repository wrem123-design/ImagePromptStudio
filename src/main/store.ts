import { app, safeStorage } from "electron";
import { promises as fs } from "node:fs";
import path from "node:path";

import {
  DEFAULT_ANALYSIS_PRESET,
  normalizeResponsePrefix,
  validateAnalysisPresets,
  normalizeAnalysisPresetState,
} from "../shared/analysisPresets";
import { normalizeUiScale, PROVIDER_DEFAULTS } from "../shared/catalog";
import {
  DEFAULT_CHAT_SYSTEM_PROMPT,
  migrateChatSystemPrompt,
  normalizeChatSystemPrompt,
} from "../shared/chatPersona";
import { normalizeResponseSettings } from "../shared/responseSettings";
import type {
  AnalysisPreset,
  CreateGalleryRecordInput,
  GalleryRecord,
  GenerationAttachment,
  ProviderProfile,
  ProviderProfileInput,
  RuleSlot,
  StudioSettings,
} from "../shared/types";

interface StoredProvider extends Omit<
  ProviderProfile,
  "apiKeyConfigured" | "serviceAccountConfigured"
> {
  encryptedApiKey: string;
  encryptedServiceAccount: string;
}

type StoredSettings = Omit<
  StudioSettings,
  "providers" | "analysisPresets" | "activeAnalysisPresetId"
> & {
  analysisPresets?: AnalysisPreset[];
  activeAnalysisPresetId?: string;
  rules?: RuleSlot[];
};

interface StoredData {
  settings: StoredSettings;
  providers: StoredProvider[];
  gallery: GalleryRecord[];
}

const DEFAULT_RULES = [
  {
    id: "visual-fidelity",
    title: "시각적 충실도",
    content:
      "보이는 피사체 수, 인물 특징, 자세, 의상, 환경, 조명, 색상과 이미지 매체를 충실하게 보존합니다.",
    enabled: true,
  },
  {
    id: "prompt-order",
    title: "프롬프트 순서",
    content:
      "피사체와 외형, 동작과 자세, 카메라와 구도, 환경, 조명과 색상, 매체와 마감 순서로 작성합니다.",
    enabled: true,
  },
  {
    id: "no-invention",
    title: "근거 없는 창작 금지",
    content:
      "이름, 보이지 않는 신체, 배경 이야기, 브랜드, 화면 밖 사물을 지어내지 않습니다. 불확실한 부분은 중립적인 시각 언어로 씁니다.",
    enabled: true,
  },
  {
    id: "generation-ready",
    title: "생성 모델용 문장",
    content:
      "이미지 생성 모델에 적합한 구체적 영어 표현을 쉼표 중심으로 간결하게 작성하고 분석 설명은 출력하지 않습니다.",
    enabled: true,
  },
  {
    id: "momentary-priority",
    title: "순간 지시 우선",
    content:
      "현재 입력한 추가 지시를 마지막 우선 규칙으로 적용하되 관련 없는 기존 규칙은 유지합니다.",
    enabled: true,
  },
];

const LEGACY_RULE_CONTENTS: Record<string, string> = {
  "visual-fidelity":
    "Faithfully preserve visible subject count, identity cues, pose, clothing, environment, lighting, palette, and image medium.",
  "prompt-order":
    "Write in this order: subject and appearance, action and pose, camera and composition, environment, lighting and color, medium and finish.",
  "no-invention":
    "Do not invent names, hidden anatomy, backstory, brands, or off-frame objects. Use neutral visual wording when a detail is uncertain.",
  "generation-ready":
    "Use concrete, comma-efficient English suitable for an image-generation model. Do not explain the analysis.",
  "momentary-priority":
    "Apply the user's current extra instruction as the final local override, without discarding unrelated reusable rules.",
};

const DEFAULT_PROVIDER: StoredProvider = {
  id: "gemini-default",
  name: "Gemini",
  kind: "gemini",
  baseUrl: PROVIDER_DEFAULTS.gemini.baseUrl,
  model: PROVIDER_DEFAULTS.gemini.model,
  projectId: "",
  location: "global",
  temperature: 0.4,
  maxTokens: 4096,
  encryptedApiKey: "",
  encryptedServiceAccount: "",
};

const DEFAULT_CEREBRAS_PROVIDER: StoredProvider = {
  id: "cerebras-default",
  name: "Cerebras Cloud",
  kind: "cerebras",
  baseUrl: PROVIDER_DEFAULTS.cerebras.baseUrl,
  model: PROVIDER_DEFAULTS.cerebras.model,
  projectId: "",
  location: "global",
  temperature: 0.4,
  maxTokens: 4096,
  encryptedApiKey: "",
  encryptedServiceAccount: "",
};

function defaults(): StoredData {
  return {
    settings: {
      analysisPresets: [{ ...DEFAULT_ANALYSIS_PRESET }],
      activeAnalysisPresetId: DEFAULT_ANALYSIS_PRESET.id,
      responseMode: "super-ooc",
      analysisMode: false,
      expressionLevel: 1,
      outputLanguage: "English",
      chatSystemPrompt: DEFAULT_CHAT_SYSTEM_PROMPT,
      theme: "darkroom",
      uiScale: 100,
      activeProviderId: DEFAULT_PROVIDER.id,
    },
    providers: [DEFAULT_PROVIDER, DEFAULT_CEREBRAS_PROVIDER],
    gallery: [],
  };
}

function publicProvider(provider: StoredProvider): ProviderProfile {
  return {
    id: provider.id,
    name: provider.name,
    kind: provider.kind,
    baseUrl: provider.baseUrl,
    model: provider.model,
    projectId: provider.projectId,
    location: provider.location,
    temperature: provider.temperature,
    maxTokens: provider.maxTokens,
    apiKeyConfigured: provider.encryptedApiKey.length > 0,
    serviceAccountConfigured: provider.encryptedServiceAccount.length > 0,
  };
}

export class StudioStore {
  private readonly dataFile: string;
  private readonly imagesDirectory: string;
  private data: StoredData = defaults();

  public constructor() {
    const userData = app.getPath("userData");
    this.dataFile = path.join(userData, "studio-data.json");
    this.imagesDirectory = path.join(userData, "gallery-images");
  }

  public async initialize(): Promise<void> {
    await fs.mkdir(this.imagesDirectory, { recursive: true });
    try {
      const text = await fs.readFile(this.dataFile, "utf8");
      const candidate: unknown = JSON.parse(text);
      if (this.isStoredData(candidate)) {
        this.data = candidate;
        this.migrateStoredData();
        await this.persist();
      }
    } catch (error: unknown) {
      if (!this.isMissingFile(error)) {
        throw error;
      }
      await this.persist();
    }
  }

  public getSettings(): StudioSettings {
    const normalized = normalizeAnalysisPresetState({
      presets: this.data.settings.analysisPresets,
      activePresetId: this.data.settings.activeAnalysisPresetId,
      legacyRules: this.data.settings.rules ?? [],
    });
    return {
      ...this.data.settings,
      theme: this.data.settings.theme ?? "darkroom",
      uiScale: normalizeUiScale(this.data.settings.uiScale),
      chatSystemPrompt: normalizeChatSystemPrompt(
        this.data.settings.chatSystemPrompt,
      ),
      analysisPresets: normalized.presets,
      activeAnalysisPresetId: normalized.activePresetId,
      providers: this.data.providers.map(publicProvider),
    };
  }

  public async saveSettings(settings: StudioSettings): Promise<StudioSettings> {
    validateAnalysisPresets(settings.analysisPresets);
    const normalizedPresets = normalizeAnalysisPresetState({
      presets: settings.analysisPresets.map((preset) => ({
        id: preset.id,
        title: preset.title.trim() || "이름 없는 분석 가이드",
        guide: preset.guide,
        responsePrefix: normalizeResponsePrefix(preset.responsePrefix),
      })),
      activePresetId: settings.activeAnalysisPresetId,
      legacyRules: [],
    });
    this.data.settings = {
      analysisPresets: normalizedPresets.presets,
      activeAnalysisPresetId: normalizedPresets.activePresetId,
      responseMode: settings.responseMode,
      analysisMode: settings.analysisMode,
      expressionLevel: settings.expressionLevel,
      outputLanguage: settings.outputLanguage.trim() || "English",
      chatSystemPrompt: normalizeChatSystemPrompt(settings.chatSystemPrompt),
      theme: settings.theme,
      uiScale: normalizeUiScale(settings.uiScale),
      activeProviderId: settings.activeProviderId,
    };
    await this.persist();
    return this.getSettings();
  }

  public async saveProvider(
    input: ProviderProfileInput,
  ): Promise<StudioSettings> {
    const existingIndex = this.data.providers.findIndex(
      (provider) => provider.id === input.id,
    );
    const existing =
      existingIndex >= 0 ? this.data.providers[existingIndex] : undefined;
    const provider: StoredProvider = {
      id: input.id,
      name: input.name.trim(),
      kind: input.kind,
      baseUrl: input.baseUrl.trim().replace(/\/+$/, ""),
      model: input.model.trim(),
      projectId: input.projectId.trim(),
      location: input.location.trim() || "global",
      temperature: input.temperature,
      maxTokens: input.maxTokens,
      encryptedApiKey:
        input.keepExistingApiKey && existing
          ? existing.encryptedApiKey
          : this.encrypt(input.apiKey ?? ""),
      encryptedServiceAccount:
        input.keepExistingServiceAccount && existing
          ? existing.encryptedServiceAccount
          : this.encrypt(input.serviceAccountJson ?? ""),
    };
    if (existingIndex >= 0) {
      this.data.providers[existingIndex] = provider;
    } else {
      this.data.providers.push(provider);
    }
    this.data.settings.activeProviderId = provider.id;
    await this.persist();
    return this.getSettings();
  }

  public async deleteProvider(providerId: string): Promise<StudioSettings> {
    if (this.data.providers.length <= 1) {
      throw new Error("프로바이더는 최소 하나 필요합니다.");
    }
    this.data.providers = this.data.providers.filter(
      (provider) => provider.id !== providerId,
    );
    if (this.data.settings.activeProviderId === providerId) {
      this.data.settings.activeProviderId = this.data.providers[0]?.id ?? "";
    }
    await this.persist();
    return this.getSettings();
  }

  public getProvider(providerId: string): StoredProvider {
    const provider = this.data.providers.find(
      (candidate) => candidate.id === providerId,
    );
    if (!provider) {
      throw new Error("선택한 프로바이더를 찾을 수 없습니다.");
    }
    return provider;
  }

  public getApiKey(providerId: string): string {
    return this.decrypt(this.getProvider(providerId).encryptedApiKey);
  }

  public getServiceAccount(providerId: string): string {
    return this.decrypt(
      this.getProvider(providerId).encryptedServiceAccount,
    );
  }

  public listGallery(): GalleryRecord[] {
    return [...this.data.gallery].sort((left, right) =>
      right.createdAt.localeCompare(left.createdAt),
    );
  }

  public async createGalleryRecord(
    input: CreateGalleryRecordInput,
  ): Promise<GalleryRecord> {
    const id = crypto.randomUUID();
    const extension = this.extensionFor(input.image.mimeType);
    const filename = `${id}${extension}`;
    await fs.writeFile(
      path.join(this.imagesDirectory, filename),
      input.image.data,
    );
    const record: GalleryRecord = {
      id,
      createdAt: new Date().toISOString(),
      prompt: input.prompt,
      instruction: input.instruction,
      imageName: input.image.name,
      imageUrl: `studio-image://local/${filename}`,
      providerName: input.providerName,
      model: input.model,
    };
    this.data.gallery.unshift(record);
    await this.persist();
    return record;
  }

  public async readGalleryImage(
    recordId: string,
  ): Promise<GenerationAttachment> {
    const record = this.data.gallery.find((item) => item.id === recordId);
    if (!record) {
      throw new Error("갤러리 항목을 찾을 수 없습니다.");
    }
    const filename = record.imageUrl.split("/").pop() ?? "";
    const imagePath = this.resolveImagePath(filename);
    if (!imagePath) {
      throw new Error("갤러리 이미지 파일을 찾을 수 없습니다.");
    }
    const data = new Uint8Array(await fs.readFile(imagePath));
    return {
      name: record.imageName,
      mimeType: this.mimeTypeFor(filename),
      data,
    };
  }

  public async updateGalleryRecord(input: {
    recordId: string;
    prompt: string;
    instruction: string;
    providerName: string;
    model: string;
  }): Promise<GalleryRecord> {
    const index = this.data.gallery.findIndex(
      (item) => item.id === input.recordId,
    );
    if (index < 0) {
      throw new Error("갤러리 항목을 찾을 수 없습니다.");
    }
    const existing = this.data.gallery[index];
    if (!existing) {
      throw new Error("갤러리 항목을 찾을 수 없습니다.");
    }
    const updated: GalleryRecord = {
      ...existing,
      prompt: input.prompt,
      instruction: input.instruction,
      providerName: input.providerName,
      model: input.model,
    };
    this.data.gallery[index] = updated;
    await this.persist();
    return updated;
  }

  public async deleteGalleryRecord(
    recordId: string,
  ): Promise<GalleryRecord[]> {
    const record = this.data.gallery.find((item) => item.id === recordId);
    if (record) {
      const filename = record.imageUrl.split("/").pop() ?? "";
      if (filename && path.basename(filename) === filename) {
        await fs.rm(path.join(this.imagesDirectory, filename), { force: true });
      }
    }
    this.data.gallery = this.data.gallery.filter(
      (item) => item.id !== recordId,
    );
    await this.persist();
    return this.listGallery();
  }

  public resolveImagePath(filename: string): string | null {
    if (!filename || path.basename(filename) !== filename) {
      return null;
    }
    const resolved = path.resolve(this.imagesDirectory, filename);
    const root = `${path.resolve(this.imagesDirectory)}${path.sep}`;
    return resolved.startsWith(root) ? resolved : null;
  }

  private encrypt(value: string): string {
    if (!value) {
      return "";
    }
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("이 PC에서 자격 증명 암호화를 사용할 수 없습니다.");
    }
    return safeStorage.encryptString(value).toString("base64");
  }

  private decrypt(value: string): string {
    if (!value) {
      return "";
    }
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("저장된 자격 증명을 복호화할 수 없습니다.");
    }
    return safeStorage.decryptString(Buffer.from(value, "base64"));
  }

  private extensionFor(mimeType: string): string {
    const extensions: Record<string, string> = {
      "image/png": ".png",
      "image/jpeg": ".jpg",
      "image/webp": ".webp",
      "image/gif": ".gif",
    };
    return extensions[mimeType] ?? ".img";
  }

  private mimeTypeFor(filename: string): string {
    const extension = path.extname(filename).toLowerCase();
    const mimeTypes: Record<string, string> = {
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".gif": "image/gif",
    };
    return mimeTypes[extension] ?? "image/png";
  }

  private async persist(): Promise<void> {
    const temporary = `${this.dataFile}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(this.data, null, 2), "utf8");
    await fs.rename(temporary, this.dataFile);
  }

  private migrateStoredData(): void {
    this.data.settings.theme ??= "darkroom";
    this.data.settings.uiScale = normalizeUiScale(this.data.settings.uiScale);
    this.data.settings.chatSystemPrompt = migrateChatSystemPrompt(
      this.data.settings.chatSystemPrompt,
    );
    const responseSettings = normalizeResponseSettings(
      this.data.settings.responseMode,
      this.data.settings.analysisMode,
    );
    this.data.settings.responseMode = responseSettings.responseMode;
    this.data.settings.analysisMode = responseSettings.analysisMode;
    this.data.settings.rules = (this.data.settings.rules ?? []).map((rule) => {
      if (LEGACY_RULE_CONTENTS[rule.id] !== rule.content) {
        return rule;
      }
      return {
        ...(DEFAULT_RULES.find((candidate) => candidate.id === rule.id) ?? rule),
        enabled: rule.enabled,
      };
    });
    const normalized = normalizeAnalysisPresetState({
      presets: this.data.settings.analysisPresets,
      activePresetId: this.data.settings.activeAnalysisPresetId,
      legacyRules: this.data.settings.rules,
    });
    this.data.settings.analysisPresets = normalized.presets;
    this.data.settings.activeAnalysisPresetId = normalized.activePresetId;
    delete this.data.settings.rules;
    const defaultGemini = this.data.providers.find(
      (provider) => provider.id === DEFAULT_PROVIDER.id,
    );
    if (defaultGemini?.model === "gemini-2.5-flash") {
      defaultGemini.model = PROVIDER_DEFAULTS.gemini.model;
    }
    if (!this.data.providers.some((provider) => provider.kind === "cerebras")) {
      this.data.providers.push({ ...DEFAULT_CEREBRAS_PROVIDER });
    }
  }

  private isStoredData(value: unknown): value is StoredData {
    if (typeof value !== "object" || value === null) {
      return false;
    }
    const candidate = value as {
      settings?: unknown;
      providers?: unknown;
      gallery?: unknown;
    };
    return (
      typeof candidate.settings === "object" &&
      candidate.settings !== null &&
      Array.isArray(candidate.providers) &&
      Array.isArray(candidate.gallery)
    );
  }

  private isMissingFile(error: unknown): boolean {
    return (
      error instanceof Error &&
      "code" in error &&
      (error as NodeJS.ErrnoException).code === "ENOENT"
    );
  }
}

export type StoredProviderProfile = StoredProvider;
