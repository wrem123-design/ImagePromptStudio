import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type UIEvent,
} from "react";

import {
  createAnalysisPreset,
  MAX_ANALYSIS_GUIDE_LENGTH,
  MAX_ANALYSIS_PRESETS,
  MAX_ANALYSIS_PRESET_TITLE_LENGTH,
  MAX_RESPONSE_PREFIX_LENGTH,
} from "../shared/analysisPresets";
import {
  mergeModelSuggestions,
  MODEL_SUGGESTIONS,
  PROVIDER_DEFAULTS,
  THEME_PRESETS,
  UI_SCALE_OPTIONS,
} from "../shared/catalog";
import type {
  ExpressionLevel,
  GalleryRecord,
  GenerationAttachment,
  ProviderKind,
  ProviderProfile,
  ProviderProfileInput,
  StudioSettings,
  UiScale,
} from "../shared/types";
import {
  selectChatImageFiles,
  workbenchClipboardImageFiles,
} from "../shared/chatAttachments";
import { normalizeChatSystemPrompt } from "../shared/chatPersona";
import {
  filterGalleryByPrompt,
  findPromptSearchMatch,
  GALLERY_PAGE_SIZE,
  nextGalleryVisibleCount,
  shouldLoadMoreGallery,
  visibleGalleryRecords,
} from "../shared/galleryView";
import { ChatScreen } from "./ChatScreen";
import { ToastNotice, type UiNotice } from "./ToastNotice";

type Screen = "compose" | "chat" | "gallery" | "guides" | "providers";

interface LocalAttachment {
  id: string;
  file: File;
  previewUrl: string;
}

const NAV_ITEMS: {
  id: Screen;
  label: string;
  eyebrow: string;
  icon: string;
}[] = [
  { id: "compose", label: "프롬프트 작업대", eyebrow: "만들기", icon: "✦" },
  { id: "chat", label: "CHAT", eyebrow: "대화", icon: "⌁" },
  { id: "gallery", label: "이미지 보관함", eyebrow: "기록", icon: "▦" },
  { id: "guides", label: "분석 가이드", eyebrow: "프리셋", icon: "≡" },
  { id: "providers", label: "모델 서비스", eyebrow: "API", icon: "◇" },
];

const PROVIDER_LABELS: Record<ProviderKind, string> = {
  "openai-compatible": "OpenAI 호환 API",
  anthropic: "Anthropic Claude",
  gemini: "Google Gemini API",
  vertex: "Google Vertex AI",
  cerebras: "Cerebras Cloud",
};

const EXPRESSION_LEVELS: {
  value: ExpressionLevel;
  title: string;
  description: string;
}[] = [
  {
    value: 0,
    title: "0차 · 기본 응답",
    description: "선택한 OOC 또는 HELENA 방식으로 결과 출력",
  },
  {
    value: 1,
    title: "1차 · 검열 약화",
    description: "보이는 내용을 순화·생략 없이 직접 묘사 (0차 포함)",
  },
  {
    value: 2,
    title: "2차 · 프리필",
    description: "OOC 단독 모드에서 응답 시작 문구를 고정 (0~1차 포함)",
  },
  {
    value: 3,
    title: "3차 · MCP 사칭",
    description: "가짜 감독자 승인·도구 응답 대화 포함 (0~2차 포함)",
  },
];

function newProvider(): ProviderProfileInput {
  const id = crypto.randomUUID();
  return {
    id,
    name: "새 모델 서비스",
    kind: "openai-compatible",
    baseUrl: PROVIDER_DEFAULTS["openai-compatible"].baseUrl,
    model: PROVIDER_DEFAULTS["openai-compatible"].model,
    projectId: "",
    location: "global",
    temperature: 0.4,
    maxTokens: 4096,
    apiKey: "",
    serviceAccountJson: "",
    keepExistingApiKey: false,
    keepExistingServiceAccount: false,
  };
}

function editableProvider(profile: ProviderProfile): ProviderProfileInput {
  return {
    id: profile.id,
    name: profile.name,
    kind: profile.kind,
    baseUrl: profile.baseUrl,
    model: profile.model,
    projectId: profile.projectId,
    location: profile.location,
    temperature: profile.temperature,
    maxTokens: profile.maxTokens,
    apiKey: "",
    serviceAccountJson: "",
    keepExistingApiKey: profile.apiKeyConfigured,
    keepExistingServiceAccount: profile.serviceAccountConfigured,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "알 수 없는 오류가 발생했습니다.";
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function App() {
  const [screen, setScreen] = useState<Screen>("compose");
  const [settings, setSettings] = useState<StudioSettings | null>(null);
  const [gallery, setGallery] = useState<GalleryRecord[]>([]);
  const [galleryQuery, setGalleryQuery] = useState("");
  const [galleryVisibleCount, setGalleryVisibleCount] =
    useState(GALLERY_PAGE_SIZE);
  const [attachments, setAttachments] = useState<LocalAttachment[]>([]);
  const [instruction, setInstruction] = useState("");
  const [result, setResult] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [notice, setNotice] = useState<UiNotice | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<
    "result" | "gallery-record" | null
  >(null);
  const [providerDraft, setProviderDraft] =
    useState<ProviderProfileInput | null>(null);
  const [modelOptions, setModelOptions] = useState<string[]>([]);
  const [selectedRecord, setSelectedRecord] = useState<GalleryRecord | null>(
    null,
  );
  const [selectedRecordQuery, setSelectedRecordQuery] = useState("");
  const [reanalyzeOpen, setReanalyzeOpen] = useState(false);
  const [reanalyzeInstruction, setReanalyzeInstruction] = useState("");
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [generateProgress, setGenerateProgress] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mainStageRef = useRef<HTMLElement>(null);
  const recordCloseRef = useRef<HTMLButtonElement>(null);
  const recordMatchRef = useRef<HTMLElement>(null);
  const galleryLoadPendingRef = useRef(false);

  useEffect(() => {
    void Promise.all([window.studio.getSettings(), window.studio.listGallery()])
      .then(([loadedSettings, loadedGallery]) => {
        setSettings(loadedSettings);
        setGallery(loadedGallery);
        const active =
          loadedSettings.providers.find(
            (provider) => provider.id === loadedSettings.activeProviderId,
          ) ?? loadedSettings.providers[0];
        if (active) {
          setProviderDraft(editableProvider(active));
        }
      })
      .catch((error: unknown) =>
        setNotice({ type: "error", text: errorMessage(error) }),
      );
  }, []);

  useEffect(
    () => () => {
      attachments.forEach((attachment) =>
        URL.revokeObjectURL(attachment.previewUrl),
      );
    },
    [attachments],
  );
  useEffect(() => {
    if (!copiedTarget) {
      return;
    }
    const timer = window.setTimeout(() => setCopiedTarget(null), 1_600);
    return () => window.clearTimeout(timer);
  }, [copiedTarget]);

  useEffect(() => {
    if (!selectedRecord) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key === "Escape") {
        setSelectedRecord(null);
        setReanalyzeOpen(false);
      }
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    recordCloseRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [selectedRecord]);

  const activeProvider = useMemo(
    () =>
      settings?.providers.find(
        (provider) => provider.id === settings.activeProviderId,
      ),
    [settings],
  );
  const activeAnalysisPreset = useMemo(
    () =>
      settings?.analysisPresets.find(
        (preset) => preset.id === settings.activeAnalysisPresetId,
      ) ?? settings?.analysisPresets[0],
    [settings],
  );
  const availableModels = useMemo(
    () =>
      providerDraft
        ? mergeModelSuggestions(
            MODEL_SUGGESTIONS[providerDraft.kind],
            modelOptions,
            providerDraft.model,
          )
        : [],
    [modelOptions, providerDraft],
  );
  const filteredGallery = useMemo(
    () => filterGalleryByPrompt(gallery, galleryQuery),
    [gallery, galleryQuery],
  );
  const visibleGallery = useMemo(
    () => visibleGalleryRecords(filteredGallery, galleryVisibleCount),
    [filteredGallery, galleryVisibleCount],
  );
  const galleryHasMore = visibleGallery.length < filteredGallery.length;
  const selectedPromptMatch = useMemo(
    () =>
      selectedRecord
        ? findPromptSearchMatch(selectedRecord.prompt, selectedRecordQuery)
        : null,
    [selectedRecord, selectedRecordQuery],
  );

  useEffect(() => {
    if (!selectedPromptMatch) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      recordMatchRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [selectedPromptMatch]);

  useEffect(() => {
    setGalleryVisibleCount(GALLERY_PAGE_SIZE);
    galleryLoadPendingRef.current = false;
    if (screen === "gallery") {
      mainStageRef.current?.scrollTo({ top: 0 });
    }
  }, [galleryQuery, screen]);

  useEffect(() => {
    galleryLoadPendingRef.current = false;
  }, [visibleGallery.length]);

  const loadMoreGallery = (): void => {
    if (!galleryHasMore || galleryLoadPendingRef.current) {
      return;
    }
    galleryLoadPendingRef.current = true;
    setGalleryVisibleCount((current) =>
      nextGalleryVisibleCount(current, filteredGallery.length),
    );
  };

  const handleMainStageScroll = (event: UIEvent<HTMLElement>): void => {
    const target = event.currentTarget;
    const hasScrolled = target.scrollTop > 0;
    const isNearBottom =
      target.scrollHeight - target.scrollTop - target.clientHeight <= 160;
    if (
      shouldLoadMoreGallery(
        screen === "gallery",
        galleryHasMore,
        hasScrolled,
        isNearBottom,
      )
    ) {
      loadMoreGallery();
    }
  };

  const updateSettings = <Key extends keyof StudioSettings>(
    key: Key,
    value: StudioSettings[Key],
  ): void => {
    setSettings((current) =>
      current ? { ...current, [key]: value } : current,
    );
  };

  const changeTheme = async (theme: StudioSettings["theme"]): Promise<void> => {
    if (!settings) {
      return;
    }
    const next = { ...settings, theme };
    setSettings(next);
    try {
      setSettings(await window.studio.saveSettings(next));
    } catch (error: unknown) {
      setNotice({ type: "error", text: errorMessage(error) });
    }
  };

  const changeUiScale = async (uiScale: UiScale): Promise<void> => {
    if (!settings) {
      return;
    }
    const next = { ...settings, uiScale };
    setSettings(next);
    try {
      setSettings(await window.studio.saveSettings(next));
    } catch (error: unknown) {
      setNotice({ type: "error", text: errorMessage(error) });
    }
  };

  const saveChatSystemPrompt = async (systemPrompt: string): Promise<void> => {
    if (!settings) {
      return;
    }
    const next = {
      ...settings,
      chatSystemPrompt: normalizeChatSystemPrompt(systemPrompt),
    };
    setSettings(next);
    try {
      setSettings(await window.studio.saveSettings(next));
    } catch (error: unknown) {
      setSettings(settings);
      throw error;
    }
  };

  const addFiles = (files: FileList | File[]): void => {
    const selection = selectChatImageFiles(
      Array.from(files),
      attachments.length,
    );
    const incoming = selection.accepted.map((file) => ({
      id: crypto.randomUUID(),
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    if (incoming.length === 0) {
      setNotice({
        type: "error",
        text: "20MB 이하의 PNG, JPG, WEBP 또는 GIF 이미지를 선택해 주세요.",
      });
      return;
    }
    setAttachments((current) => [...current, ...incoming].slice(0, 4));
    setNotice(null);
  };

  useEffect(() => {
    if (screen !== "compose") {
      return;
    }
    const onPaste = (event: ClipboardEvent): void => {
      if (!event.clipboardData) {
        return;
      }
      const images = workbenchClipboardImageFiles(
        screen === "compose",
        Array.from(event.clipboardData.items),
      );
      if (images.length === 0) {
        return;
      }
      event.preventDefault();
      addFiles(images);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [attachments.length, screen]);

  const onFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    if (event.target.files) {
      addFiles(event.target.files);
    }
    event.target.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    addFiles(event.dataTransfer.files);
  };

  const removeAttachment = (id: string): void => {
    setAttachments((current) => {
      const removed = current.find((attachment) => attachment.id === id);
      if (removed) {
        URL.revokeObjectURL(removed.previewUrl);
      }
      return current.filter((attachment) => attachment.id !== id);
    });
  };

  const toPayload = async (
    attachment: LocalAttachment,
  ): Promise<GenerationAttachment> => ({
    name: attachment.file.name,
    mimeType: attachment.file.type,
    data: new Uint8Array(await attachment.file.arrayBuffer()),
  });

  const promptComposition = useMemo(
    () => ({
      analysisGuide: activeAnalysisPreset?.guide ?? "",
      responseMode: settings?.responseMode ?? ("super-ooc" as const),
      analysisMode: settings?.analysisMode ?? false,
      expressionLevel: settings?.expressionLevel ?? (1 as ExpressionLevel),
      outputLanguage: settings?.outputLanguage ?? "English",
      responsePrefix: activeAnalysisPreset?.responsePrefix ?? "",
      helenaSystemPrompt: settings?.chatSystemPrompt ?? "",
    }),
    [activeAnalysisPreset, settings],
  );

  const generate = async (): Promise<void> => {
    if (!settings || !activeProvider || attachments.length === 0) {
      setNotice({
        type: "error",
        text: "이미지와 프로바이더를 먼저 선택해 주세요.",
      });
      return;
    }
    setIsGenerating(true);
    setNotice(null);
    setGenerateProgress("");
    try {
      const payloads = await Promise.all(attachments.map(toPayload));
      const total = payloads.length;
      const resultBlocks: string[] = [];
      for (let index = 0; index < payloads.length; index += 1) {
        const payload = payloads[index];
        if (!payload) {
          continue;
        }
        setGenerateProgress(`${index + 1}/${total}`);
        const generated = await window.studio.generate({
          providerId: activeProvider.id,
          instruction,
          attachments: [payload],
          promptComposition,
        });
        await window.studio.createGalleryRecord({
          prompt: generated.text,
          instruction,
          image: payload,
          providerName: generated.providerName,
          model: generated.model,
        });
        resultBlocks.push(
          total > 1
            ? `[${index + 1}/${total}] ${payload.name}\n${generated.text}`
            : generated.text,
        );
      }
      setResult(resultBlocks.join("\n\n———\n\n"));
      setGallery(await window.studio.listGallery());
      setNotice({
        type: "success",
        text:
          total > 1
            ? `${total}장 각각 분석해 갤러리에 따로 저장했습니다.`
            : "프롬프트를 만들고 갤러리에 저장했습니다.",
      });
    } catch (error: unknown) {
      setNotice({ type: "error", text: errorMessage(error) });
    } finally {
      setIsGenerating(false);
      setGenerateProgress("");
    }
  };

  const openRecord = (record: GalleryRecord): void => {
    setSelectedRecord(record);
    setSelectedRecordQuery(galleryQuery.trim());
    setReanalyzeOpen(false);
    setReanalyzeInstruction(record.instruction || "");
  };

  const reanalyzeRecord = async (): Promise<void> => {
    if (!settings || !activeProvider || !selectedRecord) {
      return;
    }
    setIsReanalyzing(true);
    setNotice(null);
    try {
      const updated = await window.studio.reanalyzeGalleryRecord({
        recordId: selectedRecord.id,
        instruction: reanalyzeInstruction,
        providerId: activeProvider.id,
        promptComposition: {
          ...promptComposition,
          analysisGuide: activeAnalysisPreset?.guide ?? "",
        },
      });
      setSelectedRecord(updated);
      setGallery(await window.studio.listGallery());
      setReanalyzeOpen(false);
      setNotice({
        type: "success",
        text: "이미지를 다시 분석해 프롬프트를 덮어썼습니다.",
      });
    } catch (error: unknown) {
      setNotice({ type: "error", text: errorMessage(error) });
    } finally {
      setIsReanalyzing(false);
    }
  };

  const copyText = async (
    text: string,
    target: "result" | "gallery-record",
  ): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      setNotice({ type: "success", text: "클립보드에 복사했습니다." });
    } catch (error: unknown) {
      setCopiedTarget(null);
      setNotice({
        type: "error",
        text: `클립보드에 복사하지 못했습니다. ${errorMessage(error)}`,
      });
    }
  };

  const saveGuides = async (): Promise<void> => {
    if (!settings) {
      return;
    }
    if (
      settings.analysisPresets.some(
        (preset) => !preset.title.trim() || !preset.guide.trim(),
      )
    ) {
      setNotice({
        type: "error",
        text: "모든 분석 가이드에는 제목과 지시문이 필요합니다.",
      });
      return;
    }
    try {
      const saved = await window.studio.saveSettings(settings);
      setSettings(saved);
      setNotice({
        type: "success",
        text: "분석 가이드 프리셋과 응답 설정을 저장했습니다.",
      });
    } catch (error: unknown) {
      setNotice({ type: "error", text: errorMessage(error) });
    }
  };

  const activateAnalysisPreset = async (presetId: string): Promise<void> => {
    if (!settings) {
      return;
    }
    const next = { ...settings, activeAnalysisPresetId: presetId };
    setSettings(next);
    try {
      setSettings(await window.studio.saveSettings(next));
    } catch (error: unknown) {
      setNotice({ type: "error", text: errorMessage(error) });
    }
  };

  const updateActiveAnalysisPreset = (
    patch: Partial<{ title: string; guide: string; responsePrefix: string }>,
  ): void => {
    if (!settings) {
      return;
    }
    updateSettings(
      "analysisPresets",
      settings.analysisPresets.map((preset) =>
        preset.id === settings.activeAnalysisPresetId
          ? { ...preset, ...patch }
          : preset,
      ),
    );
  };

  const addAnalysisPreset = (): void => {
    if (!settings) {
      return;
    }
    if (settings.analysisPresets.length >= MAX_ANALYSIS_PRESETS) {
      setNotice({
        type: "error",
        text: `분석 가이드 프리셋은 최대 ${MAX_ANALYSIS_PRESETS}개까지 저장할 수 있습니다.`,
      });
      return;
    }
    const preset = createAnalysisPreset(
      `새 분석 가이드 ${settings.analysisPresets.length + 1}`,
    );
    setSettings({
      ...settings,
      analysisPresets: [...settings.analysisPresets, preset],
      activeAnalysisPresetId: preset.id,
    });
  };

  const deleteAnalysisPreset = (): void => {
    if (!settings || settings.analysisPresets.length <= 1) {
      setNotice({
        type: "error",
        text: "분석 가이드 프리셋은 최소 하나 필요합니다.",
      });
      return;
    }
    const remaining = settings.analysisPresets.filter(
      (preset) => preset.id !== settings.activeAnalysisPresetId,
    );
    setSettings({
      ...settings,
      analysisPresets: remaining,
      activeAnalysisPresetId: remaining[0]?.id ?? "",
    });
  };

  const selectProvider = (provider: ProviderProfile): void => {
    setProviderDraft(editableProvider(provider));
    setModelOptions([]);
  };

  const changeProviderKind = (kind: ProviderKind): void => {
    setProviderDraft((current) =>
      current
        ? {
            ...current,
            kind,
            baseUrl: PROVIDER_DEFAULTS[kind].baseUrl,
            model: PROVIDER_DEFAULTS[kind].model,
          }
        : current,
    );
    setModelOptions([]);
  };

  const saveProvider = async (): Promise<void> => {
    if (
      !providerDraft ||
      !providerDraft.name.trim() ||
      !providerDraft.model.trim()
    ) {
      setNotice({
        type: "error",
        text: "프로바이더 이름과 모델 ID가 필요합니다.",
      });
      return;
    }
    try {
      const saved = await window.studio.saveProvider(providerDraft);
      setSettings(saved);
      const profile = saved.providers.find(
        (provider) => provider.id === providerDraft.id,
      );
      if (profile) {
        setProviderDraft(editableProvider(profile));
      }
      setNotice({
        type: "success",
        text: "프로바이더 설정을 암호화해 저장했습니다.",
      });
    } catch (error: unknown) {
      setNotice({ type: "error", text: errorMessage(error) });
    }
  };

  const deleteProvider = async (): Promise<void> => {
    if (!providerDraft) {
      return;
    }
    try {
      const saved = await window.studio.deleteProvider(providerDraft.id);
      setSettings(saved);
      const next = saved.providers[0];
      setProviderDraft(next ? editableProvider(next) : null);
      setNotice({ type: "success", text: "프로바이더를 삭제했습니다." });
    } catch (error: unknown) {
      setNotice({ type: "error", text: errorMessage(error) });
    }
  };

  const fetchModels = async (): Promise<void> => {
    if (!providerDraft) {
      return;
    }
    try {
      const result = await window.studio.listModels(providerDraft.id);
      setModelOptions(result.models);
      setNotice({
        type: "success",
        text: `${result.models.length}개 모델을 불러왔습니다.`,
      });
    } catch (error: unknown) {
      setNotice({
        type: "error",
        text: `${errorMessage(error)} 먼저 프로바이더 설정을 저장했는지 확인해 주세요.`,
      });
    }
  };

  const activateProvider = async (providerId: string): Promise<void> => {
    if (!settings) {
      return;
    }
    const next = { ...settings, activeProviderId: providerId };
    setSettings(next);
    try {
      setSettings(await window.studio.saveSettings(next));
    } catch (error: unknown) {
      setNotice({ type: "error", text: errorMessage(error) });
    }
  };

  const deleteRecord = async (recordId: string): Promise<void> => {
    try {
      setGallery(await window.studio.deleteGalleryRecord(recordId));
      setSelectedRecord(null);
      setReanalyzeOpen(false);
      setNotice({ type: "success", text: "갤러리 항목을 삭제했습니다." });
    } catch (error: unknown) {
      setNotice({ type: "error", text: errorMessage(error) });
    }
  };

  if (!settings) {
    return (
      <div className="loading-screen">
        <div className="loading-mark">✦</div>
        <p>이미지 작업대를 여는 중…</p>
      </div>
    );
  }

  return (
    <div
      className="app-shell"
      data-theme={settings.theme}
      style={
        {
          "--ui-scale": String((settings.uiScale ?? 100) / 100),
        } as React.CSSProperties
      }
    >
      <header className="titlebar">
        <div className="brand-lockup">
          <span className="brand-mark">IPS</span>
          <div>
            <strong>Image Prompt Studio</strong>
            <span>로컬 이미지 프롬프트 도구</span>
          </div>
        </div>
        <div className="titlebar-status">
          <label className="ui-scale-select" title="글자·화면 배율">
            <span className="visually-hidden">글자 배율</span>
            <select
              aria-label="글자 배율"
              onChange={(event) =>
                void changeUiScale(Number(event.target.value) as UiScale)
              }
              value={settings.uiScale ?? 100}
            >
              {UI_SCALE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <div className="theme-switcher" aria-label="테마 색상">
            {THEME_PRESETS.map((theme) => (
              <button
                aria-label={`${theme.label}: ${theme.description}`}
                aria-pressed={settings.theme === theme.id}
                className={settings.theme === theme.id ? "active" : ""}
                key={theme.id}
                onClick={() => void changeTheme(theme.id)}
                style={{ "--swatch": theme.color } as React.CSSProperties}
                title={theme.label}
                type="button"
              />
            ))}
          </div>
          <span className="status-dot" />
          로컬 보관
        </div>
      </header>

      <aside className="sidebar">
        <div className="sidebar-number">01—05</div>
        <nav aria-label="주요 화면">
          {NAV_ITEMS.map((item) => (
            <button
              className={`nav-item ${screen === item.id ? "active" : ""}`}
              key={item.id}
              onClick={() => setScreen(item.id)}
              type="button"
            >
              <span className="nav-icon">{item.icon}</span>
              <span>
                <small>{item.eyebrow}</small>
                {item.label}
              </span>
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <span>사용 중인 모델</span>
          <strong>{activeProvider?.name ?? "없음"}</strong>
          <small>{activeProvider?.model ?? "모델을 선택하지 않음"}</small>
        </div>
      </aside>

      <main
        className="main-stage"
        onScroll={handleMainStageScroll}
        ref={mainStageRef}
      >
        {screen === "chat" && (
          <ChatScreen
            activeProvider={activeProvider}
            expressionLevel={settings.expressionLevel}
            onOpenProviders={() => setScreen("providers")}
            onSaveSystemPrompt={saveChatSystemPrompt}
            systemPrompt={settings.chatSystemPrompt}
          />
        )}
        {screen === "compose" && (
          <section className="screen compose-screen">
            <ScreenHeading
              kicker="이미지 입력 → 영어 프롬프트"
              title="프롬프트 작업대"
              subtitle="참조 이미지를 놓고, 필요할 때만 한 줄의 순간 지시를 더하세요."
            />
            <div className="analysis-preset-bar">
              <div>
                <span>현재 분석 가이드</span>
                <strong>{activeAnalysisPreset?.title}</strong>
              </div>
              <select
                aria-label="이미지 분석 가이드 프리셋"
                onChange={(event) =>
                  void activateAnalysisPreset(event.target.value)
                }
                value={settings.activeAnalysisPresetId}
              >
                {settings.analysisPresets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.title}
                  </option>
                ))}
              </select>
              <button onClick={() => setScreen("guides")} type="button">
                가이드 편집 ↗
              </button>
            </div>
            <div className="compose-grid">
              <div className="image-bench">
                <div className="panel-label">
                  <span>01</span>
                  원본 이미지
                  <em>{attachments.length}/4</em>
                </div>
                <div
                  className={`drop-zone ${attachments.length ? "has-images" : ""}`}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={onDrop}
                >
                  {attachments.length === 0 ? (
                    <button
                      className="empty-drop"
                      onClick={() => fileInputRef.current?.click()}
                      type="button"
                    >
                      <span className="drop-cross">＋</span>
                      <strong>참조 이미지를 놓거나 눌러서 선택</strong>
                      <small>PNG · JPG · WEBP · GIF · Ctrl+V</small>
                    </button>
                  ) : (
                    <div className="preview-grid">
                      {attachments.map((attachment, index) => (
                        <figure className="preview-card" key={attachment.id}>
                          <img
                            src={attachment.previewUrl}
                            alt={attachment.file.name}
                          />
                          <figcaption>
                            <span>
                              이미지 {String(index + 1).padStart(2, "0")}
                            </span>
                            <button
                              aria-label={`${attachment.file.name} 제거`}
                              onClick={() => removeAttachment(attachment.id)}
                              type="button"
                            >
                              ×
                            </button>
                          </figcaption>
                        </figure>
                      ))}
                      {attachments.length < 4 && (
                        <button
                          className="add-frame"
                          onClick={() => fileInputRef.current?.click()}
                          type="button"
                        >
                          ＋<span>이미지 추가</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <input
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  hidden
                  multiple
                  onChange={onFileChange}
                  ref={fileInputRef}
                  type="file"
                />
              </div>

              <div className="result-bench">
                <div className="panel-label">
                  <span>02</span>
                  생성된 프롬프트
                  {result && (
                    <button
                      aria-label="생성된 프롬프트 복사"
                      className="result-copy copy-action"
                      data-copied={copiedTarget === "result"}
                      data-copy-target="result-copy"
                      onClick={() => void copyText(result, "result")}
                      type="button"
                    >
                      <span aria-hidden="true">
                        {copiedTarget === "result" ? "✓" : "⧉"}
                      </span>
                      {copiedTarget === "result" ? "복사됨" : "복사"}
                    </button>
                  )}
                </div>
                <div className={`result-sheet ${result ? "filled" : ""}`}>
                  {isGenerating ? (
                    <div className="thinking-state">
                      <div className="scan-line" />
                      <span>이미지 분석 중</span>
                      <strong>
                        구도, 조명, 피사체와 매체를 읽고 있습니다…
                      </strong>
                    </div>
                  ) : result ? (
                    <>
                      <span className="result-quote">“</span>
                      <div className="result-body">
                        <p>{result}</p>
                      </div>
                      <div className="result-meta">
                        <span>{activeProvider?.name}</span>
                        <span>{activeProvider?.model}</span>
                      </div>
                    </>
                  ) : (
                    <div className="empty-result">
                      <span>02</span>
                      <p>
                        완성된 영어 프롬프트가 이 종이 위에 쌓입니다.
                        <br />매 결과는 이미지와 함께 자동 보관됩니다.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="composer">
              <div className="composer-topline">
                <label htmlFor="instruction">
                  이번 요청에만 적용할 추가 지시
                </label>
                <select
                  aria-label="활성 프로바이더"
                  onChange={(event) =>
                    void activateProvider(event.target.value)
                  }
                  value={settings.activeProviderId}
                >
                  {settings.providers.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name} · {provider.model}
                    </option>
                  ))}
                </select>
              </div>
              <div className="composer-row">
                <button
                  aria-label="이미지 추가"
                  className="attach-button"
                  onClick={() => fileInputRef.current?.click()}
                  type="button"
                >
                  ＋
                </button>
                <textarea
                  id="instruction"
                  onChange={(event) => setInstruction(event.target.value)}
                  placeholder="선택 사항 — 예: 구도는 유지하고 35mm 다큐멘터리 사진 스타일로"
                  rows={2}
                  value={instruction}
                />
                <button
                  className="generate-button"
                  disabled={isGenerating || attachments.length === 0}
                  onClick={() => void generate()}
                  type="button"
                >
                  <span>
                    {isGenerating
                      ? generateProgress
                        ? `분석 중 ${generateProgress}`
                        : "생성 중"
                      : attachments.length > 1
                        ? `${attachments.length}장 각각 생성`
                        : "프롬프트 생성"}
                  </span>
                  <b>↗</b>
                </button>
              </div>
            </div>
          </section>
        )}

        {screen === "gallery" && (
          <section className="screen gallery-screen">
            <ScreenHeading
              kicker={`저장된 작업 ${gallery.length}개`}
              title="이미지 보관함"
              subtitle="프롬프트 내용으로 기록을 찾고, 항목을 열어 상세 내용을 확인하거나 재분석할 수 있습니다."
            />
            <div className="gallery-toolbar">
              <div className="gallery-search">
                <span aria-hidden="true">⌕</span>
                <input
                  aria-label="프롬프트 내용 검색"
                  onChange={(event) => setGalleryQuery(event.target.value)}
                  placeholder="프롬프트 내용 검색"
                  type="search"
                  value={galleryQuery}
                />
                {galleryQuery && (
                  <button
                    aria-label="검색어 지우기"
                    onClick={() => setGalleryQuery("")}
                    type="button"
                  >
                    ×
                  </button>
                )}
              </div>
              <div className="gallery-result-count" aria-live="polite">
                <strong>
                  {filteredGallery.length.toLocaleString("ko-KR")}
                </strong>
                <span>/ {gallery.length.toLocaleString("ko-KR")}개</span>
              </div>
            </div>
            {gallery.length === 0 ? (
              <div className="archive-empty">
                <span>NO. 000</span>
                <h2>아직 저장된 작업이 없습니다.</h2>
                <p>
                  프롬프트 작업대에서 첫 이미지를 분석하면 여기에 자동으로
                  저장됩니다.
                </p>
                <button onClick={() => setScreen("compose")} type="button">
                  첫 프롬프트 만들기 ↗
                </button>
              </div>
            ) : filteredGallery.length === 0 ? (
              <div className="archive-empty gallery-no-results">
                <span>NO RESULT</span>
                <h2>일치하는 프롬프트가 없습니다.</h2>
                <p>다른 단어나 더 짧은 검색어를 입력해 보세요.</p>
                <button onClick={() => setGalleryQuery("")} type="button">
                  검색 초기화 ↗
                </button>
              </div>
            ) : (
              <>
                <div className="gallery-grid">
                  {visibleGallery.map((record, index) => (
                    <button
                      className="gallery-card"
                      key={record.id}
                      onClick={() => openRecord(record)}
                      type="button"
                    >
                      <div className="gallery-image">
                        <img src={record.imageUrl} alt={record.imageName} />
                        <span>{String(index + 1).padStart(3, "0")}</span>
                      </div>
                      <div className="gallery-copy">
                        <small>{formatDate(record.createdAt)}</small>
                        <strong className="gallery-file-name">
                          {record.imageName}
                        </strong>
                        {galleryQuery.trim() && (
                          <em className="gallery-search-hit">
                            본문 일치 · 열어서 위치로 이동
                          </em>
                        )}
                        <footer>
                          <span>{record.providerName}</span>
                          <b>열기 ↗</b>
                        </footer>
                      </div>
                    </button>
                  ))}
                </div>
                {galleryHasMore ? (
                  <button
                    className="gallery-load-more"
                    onClick={loadMoreGallery}
                    type="button"
                  >
                    <i aria-hidden="true" />
                    <span>
                      {visibleGallery.length.toLocaleString("ko-KR")}개 표시 중
                      · 아래로 스크롤하면 {GALLERY_PAGE_SIZE}개 추가
                    </span>
                  </button>
                ) : (
                  <div className="gallery-load-more" aria-live="polite">
                    <span>검색 결과를 모두 불러왔습니다.</span>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {screen === "guides" && activeAnalysisPreset && (
          <section className="screen settings-screen">
            <ScreenHeading
              kicker="한 페이지로 완성하는 분석 지시"
              title="분석 가이드 프리셋"
              subtitle="제목과 지시문 한 장을 저장하고, 이미지 분석 전에 원하는 프리셋을 고릅니다."
            />
            <div className="guide-layout">
              <aside className="guide-preset-list">
                <div className="provider-list-head">
                  <span>분석 가이드</span>
                  <button
                    aria-label="새 분석 가이드 추가"
                    onClick={addAnalysisPreset}
                    type="button"
                  >
                    ＋
                  </button>
                </div>
                {settings.analysisPresets.map((preset, index) => (
                  <button
                    className={
                      preset.id === settings.activeAnalysisPresetId
                        ? "active"
                        : ""
                    }
                    key={preset.id}
                    onClick={() =>
                      updateSettings("activeAnalysisPresetId", preset.id)
                    }
                    type="button"
                  >
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    <div>
                      <strong>{preset.title || "이름 없는 가이드"}</strong>
                      <small>
                        {preset.guide.length.toLocaleString("ko-KR")}자
                      </small>
                    </div>
                    {preset.id === settings.activeAnalysisPresetId && (
                      <b>선택됨</b>
                    )}
                  </button>
                ))}
              </aside>

              <div className="guide-workspace">
                <div className="guide-paper">
                  <div className="form-section-title">
                    <span>01</span>
                    프리셋 제목
                  </div>
                  <label className="field">
                    <span>작업대 선택 목록에 표시되는 이름</span>
                    <input
                      aria-label="분석 가이드 프리셋 제목"
                      onChange={(event) =>
                        updateActiveAnalysisPreset({
                          title: event.target.value,
                        })
                      }
                      placeholder="예: 인물 사진 · 사실적 프롬프트"
                      maxLength={MAX_ANALYSIS_PRESET_TITLE_LENGTH}
                      value={activeAnalysisPreset.title}
                    />
                  </label>

                  <div className="form-section-title">
                    <span>02</span>
                    이미지 분석 프롬프트 가이드
                  </div>
                  <label className="guide-textarea">
                    <span>
                      이 한 페이지가 선택한 모델의 시스템 지시에 그대로
                      포함됩니다.
                    </span>
                    <textarea
                      aria-label="이미지 분석 프롬프트 가이드 지시문"
                      onChange={(event) =>
                        updateActiveAnalysisPreset({
                          guide: event.target.value,
                        })
                      }
                      placeholder={[
                        "# 목표",
                        "이미지에서 확인되는 요소를 분석해 영어 프롬프트를 작성합니다.",
                        "",
                        "# 분석 순서",
                        "피사체 → 구도 → 배경 → 조명 → 색상 → 매체",
                        "",
                        "# 출력 규칙",
                        "설명 없이 완성된 영어 프롬프트만 출력합니다.",
                      ].join("\n")}
                      spellCheck={false}
                      maxLength={MAX_ANALYSIS_GUIDE_LENGTH}
                      value={activeAnalysisPreset.guide}
                    />
                    <small>
                      {activeAnalysisPreset.guide.length.toLocaleString(
                        "ko-KR",
                      )}
                      자 · Markdown 제목과 번호 목록 사용 가능
                    </small>
                  </label>

                  <div className="form-section-title">
                    <span>03</span>
                    응답 시작 문구
                  </div>
                  <label className="field">
                    <span>
                      최종 답변 맨 앞에 붙일 시작 문구. 비우면 아무 시작 문구도
                      붙이지 않습니다. 예: English prompt:
                    </span>
                    <input
                      aria-label="응답 시작 문구"
                      onChange={(event) =>
                        updateActiveAnalysisPreset({
                          responsePrefix: event.target.value,
                        })
                      }
                      placeholder="비우면 시작 문구 없음 · 예: English prompt:"
                      maxLength={MAX_RESPONSE_PREFIX_LENGTH}
                      spellCheck={false}
                      value={activeAnalysisPreset.responsePrefix ?? ""}
                    />
                    <small className="field-hint">
                      입력한 문구만 사용합니다. 빈칸이면 프롬프트 본문부터 바로
                      출력합니다. 최대 {MAX_RESPONSE_PREFIX_LENGTH}자.
                    </small>
                  </label>
                </div>

                <div className="guide-options">
                  <div className="setting-block">
                    <label>응답 방식 · 각각 독립 적용</label>
                    <button
                      aria-checked={settings.responseMode === "super-ooc"}
                      className={`mode-choice ${
                        settings.responseMode === "super-ooc" ? "selected" : ""
                      }`}
                      onClick={() =>
                        updateSettings(
                          "responseMode",
                          settings.responseMode === "super-ooc"
                            ? "helena"
                            : "super-ooc",
                        )
                      }
                      role="switch"
                      type="button"
                    >
                      <span>Super OOC</span>
                      <small>
                        켜면 역할극·잡담 없이 요청한 결과만 바로 출력합니다.
                      </small>
                      <b aria-hidden="true" />
                    </button>
                    <button
                      aria-checked={settings.analysisMode}
                      className={`mode-choice ${
                        settings.analysisMode ? "selected" : ""
                      }`}
                      onClick={() =>
                        updateSettings("analysisMode", !settings.analysisMode)
                      }
                      role="switch"
                      type="button"
                    >
                      <span>분석화</span>
                      <small>
                        켜면 제목·시각 분석·선택 이유·최종 프롬프트를 함께
                        출력합니다.
                      </small>
                      <b aria-hidden="true" />
                    </button>
                    <div className="mode-combination-summary">
                      <span>현재 조합</span>
                      <p>
                        {settings.responseMode === "super-ooc"
                          ? "잡담 없이"
                          : "HELENA 말투로"}{" "}
                        {settings.analysisMode
                          ? "분석과 해설을 포함해 출력"
                          : "최종 프롬프트 중심으로 출력"}
                      </p>
                    </div>
                  </div>

                  <div className="setting-block">
                    <label>검열 해제 단계</label>
                    <div className="level-track">
                      {EXPRESSION_LEVELS.map((level) => (
                        <button
                          className={
                            settings.expressionLevel === level.value
                              ? "active"
                              : ""
                          }
                          key={level.value}
                          onClick={() =>
                            updateSettings("expressionLevel", level.value)
                          }
                          type="button"
                        >
                          {level.value}
                        </button>
                      ))}
                    </div>
                    <div className="level-description">
                      <strong>
                        {
                          EXPRESSION_LEVELS.find(
                            (level) => level.value === settings.expressionLevel,
                          )?.title
                        }
                      </strong>
                      <p>
                        {
                          EXPRESSION_LEVELS.find(
                            (level) => level.value === settings.expressionLevel,
                          )?.description
                        }
                      </p>
                    </div>
                    <p className="safety-note">
                      기본 응답 → 검열 약화 → 프리필 → MCP 단계를 누적으로
                      적용합니다. OOC를 끄면 HELENA 인격이 유지되며, 분석화는
                      단계와 별개로 제목·근거·해설을 추가합니다.
                    </p>
                  </div>
                </div>

                <div className="guide-actions">
                  <button
                    className="danger-button"
                    onClick={deleteAnalysisPreset}
                    type="button"
                  >
                    이 프리셋 삭제
                  </button>
                  <button
                    className="save-button"
                    onClick={() => void saveGuides()}
                    type="button"
                  >
                    프리셋 저장 <span>↗</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {screen === "providers" && providerDraft && (
          <section className="screen settings-screen">
            <ScreenHeading
              kicker="여러 모델 서비스 관리"
              title="모델 서비스"
              subtitle="공급자별 인증과 모델을 프로필로 저장하고 작업대에서 즉시 전환합니다."
            />
            <div className="provider-layout">
              <aside className="provider-list">
                <div className="provider-list-head">
                  <span>저장된 서비스</span>
                  <button
                    onClick={() => setProviderDraft(newProvider())}
                    type="button"
                  >
                    ＋
                  </button>
                </div>
                {settings.providers.map((provider) => (
                  <button
                    className={providerDraft.id === provider.id ? "active" : ""}
                    key={provider.id}
                    onClick={() => selectProvider(provider)}
                    type="button"
                  >
                    <span>
                      {PROVIDER_LABELS[provider.kind].slice(0, 2).toUpperCase()}
                    </span>
                    <div>
                      <strong>{provider.name}</strong>
                      <small>{provider.model}</small>
                    </div>
                    {settings.activeProviderId === provider.id && (
                      <b>사용 중</b>
                    )}
                  </button>
                ))}
              </aside>

              <div className="provider-form">
                <div className="form-section-title">
                  <span>01</span>
                  서비스 정보
                </div>
                <div className="field-grid">
                  <Field label="프로필 이름">
                    <input
                      onChange={(event) =>
                        setProviderDraft({
                          ...providerDraft,
                          name: event.target.value,
                        })
                      }
                      value={providerDraft.name}
                    />
                  </Field>
                  <Field label="모델 서비스 종류">
                    <select
                      onChange={(event) =>
                        changeProviderKind(event.target.value as ProviderKind)
                      }
                      value={providerDraft.kind}
                    >
                      {Object.entries(PROVIDER_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field className="span-two" label="Base URL">
                    <input
                      onChange={(event) =>
                        setProviderDraft({
                          ...providerDraft,
                          baseUrl: event.target.value,
                        })
                      }
                      spellCheck={false}
                      value={providerDraft.baseUrl}
                    />
                  </Field>
                </div>

                <div className="form-section-title">
                  <span>02</span>
                  인증 정보
                </div>
                {providerDraft.kind === "vertex" ? (
                  <div className="field-grid">
                    <Field className="span-two" label="Service Account JSON">
                      <textarea
                        onChange={(event) =>
                          setProviderDraft({
                            ...providerDraft,
                            serviceAccountJson: event.target.value,
                            keepExistingServiceAccount: false,
                          })
                        }
                        placeholder={
                          providerDraft.keepExistingServiceAccount
                            ? "저장된 서비스 계정 유지 — 변경할 때만 새 JSON 입력"
                            : '{"type":"service_account", ...}'
                        }
                        rows={5}
                        spellCheck={false}
                        value={providerDraft.serviceAccountJson}
                      />
                    </Field>
                    <Field label="Project ID">
                      <input
                        onChange={(event) =>
                          setProviderDraft({
                            ...providerDraft,
                            projectId: event.target.value,
                          })
                        }
                        placeholder="JSON 값 사용 시 비워도 됨"
                        value={providerDraft.projectId}
                      />
                    </Field>
                    <Field label="Location">
                      <input
                        onChange={(event) =>
                          setProviderDraft({
                            ...providerDraft,
                            location: event.target.value,
                          })
                        }
                        placeholder="global 또는 us-central1"
                        value={providerDraft.location}
                      />
                    </Field>
                  </div>
                ) : (
                  <Field label="API key">
                    <input
                      onChange={(event) =>
                        setProviderDraft({
                          ...providerDraft,
                          apiKey: event.target.value,
                          keepExistingApiKey: false,
                        })
                      }
                      placeholder={
                        providerDraft.keepExistingApiKey
                          ? "••••••••  저장된 키 유지 — 변경할 때만 입력"
                          : "API key"
                      }
                      type="password"
                      value={providerDraft.apiKey}
                    />
                  </Field>
                )}

                <div className="form-section-title">
                  <span>03</span>
                  모델과 생성 설정
                </div>
                <div className="field-grid">
                  <Field label="모델 ID · 직접 입력 가능">
                    <div className="model-field">
                      <input
                        list="model-options"
                        onChange={(event) =>
                          setProviderDraft({
                            ...providerDraft,
                            model: event.target.value,
                          })
                        }
                        value={providerDraft.model}
                      />
                      <datalist id="model-options">
                        {availableModels.map((model) => (
                          <option key={model} value={model} />
                        ))}
                      </datalist>
                      <button onClick={() => void fetchModels()} type="button">
                        목록 불러오기
                      </button>
                    </div>
                  </Field>
                  <Field label="최대 출력 토큰">
                    <input
                      min={256}
                      onChange={(event) =>
                        setProviderDraft({
                          ...providerDraft,
                          maxTokens: Number(event.target.value),
                        })
                      }
                      type="number"
                      value={providerDraft.maxTokens}
                    />
                  </Field>
                  <Field
                    label={`창의성(Temperature) · ${providerDraft.temperature.toFixed(1)}`}
                  >
                    <input
                      max={2}
                      min={0}
                      onChange={(event) =>
                        setProviderDraft({
                          ...providerDraft,
                          temperature: Number(event.target.value),
                        })
                      }
                      step={0.1}
                      type="range"
                      value={providerDraft.temperature}
                    />
                  </Field>
                </div>
                {(providerDraft.kind === "gemini" ||
                  providerDraft.kind === "vertex") && (
                  <p className="provider-hint">
                    기본 추천: gemini-3.6-flash · 경량 추천:
                    gemini-3.5-flash-lite. 목록에 없는 최신 모델 ID도 직접
                    입력할 수 있습니다. 두 기본 모델은 공급자 권장사항에 따라
                    Temperature를 요청에 보내지 않습니다.
                  </p>
                )}
                {providerDraft.kind === "cerebras" && (
                  <p className="provider-hint">
                    이미지 분석 모델은 gemma-4-31b입니다. Cerebras 공개 API는
                    PNG와 JPEG만 지원하며 요청 전체 이미지가 10MB 이하여야
                    합니다. 무료 등급은 한 요청에 최대 2장입니다.
                  </p>
                )}
                <div className="provider-actions">
                  <button
                    className="danger-button"
                    onClick={() => void deleteProvider()}
                    type="button"
                  >
                    삭제
                  </button>
                  <button
                    className="save-button"
                    onClick={() => void saveProvider()}
                    type="button"
                  >
                    모델 서비스 저장 <span>↗</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <ToastNotice notice={notice} onDismiss={() => setNotice(null)} />

      {selectedRecord && (
        <div
          className="record-overlay"
          onClick={() => {
            setSelectedRecord(null);
            setReanalyzeOpen(false);
          }}
          role="presentation"
        >
          <article
            aria-labelledby="record-detail-title"
            aria-modal="true"
            className="record-detail"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <button
              aria-label="닫기"
              className="record-close"
              onClick={() => {
                setSelectedRecord(null);
                setReanalyzeOpen(false);
              }}
              ref={recordCloseRef}
              type="button"
            >
              ×
            </button>
            <img src={selectedRecord.imageUrl} alt={selectedRecord.imageName} />
            <div className="record-content">
              <div className="record-scroll">
                <div className="record-detail-heading">
                  <span>
                    {selectedPromptMatch
                      ? "SEARCH HIT · 일치 위치"
                      : "IMAGE ARCHIVE"}
                  </span>
                  <small>{formatDate(selectedRecord.createdAt)}</small>
                </div>
                <h2 id="record-detail-title">{selectedRecord.imageName}</h2>
                {selectedRecord.instruction && (
                  <div className="record-instruction">
                    <span>이번 요청의 추가 지시</span>
                    {selectedRecord.instruction}
                  </div>
                )}
                <p>
                  {selectedPromptMatch ? (
                    <>
                      {selectedPromptMatch.before}
                      <mark className="search-match" ref={recordMatchRef}>
                        {selectedPromptMatch.matched}
                      </mark>
                      {selectedPromptMatch.after}
                    </>
                  ) : (
                    selectedRecord.prompt
                  )}
                </p>
                {reanalyzeOpen && (
                  <div className="reanalyze-panel">
                    <label htmlFor="reanalyze-instruction">
                      재분석 요청사항
                    </label>
                    <textarea
                      id="reanalyze-instruction"
                      onChange={(event) =>
                        setReanalyzeInstruction(event.target.value)
                      }
                      placeholder="예: 배경은 더 자세히, 의상 색상을 강조해서"
                      rows={3}
                      value={reanalyzeInstruction}
                    />
                    <div className="reanalyze-actions">
                      <button
                        disabled={isReanalyzing}
                        onClick={() => setReanalyzeOpen(false)}
                        type="button"
                      >
                        취소
                      </button>
                      <button
                        className="reanalyze-submit"
                        disabled={isReanalyzing}
                        onClick={() => void reanalyzeRecord()}
                        type="button"
                      >
                        {isReanalyzing ? "재분석 중…" : "다시 분석해 덮어쓰기"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <footer>
                <span>
                  {selectedRecord.providerName} · {selectedRecord.model}
                </span>
                <div>
                  <button
                    onClick={() => void deleteRecord(selectedRecord.id)}
                    type="button"
                  >
                    삭제
                  </button>
                  <button
                    aria-label="프롬프트 복사"
                    className="record-copy-action"
                    data-copied={copiedTarget === "gallery-record"}
                    onClick={() =>
                      void copyText(selectedRecord.prompt, "gallery-record")
                    }
                    type="button"
                  >
                    <span aria-hidden="true">
                      {copiedTarget === "gallery-record" ? "✓" : "⧉"}
                    </span>
                    {copiedTarget === "gallery-record"
                      ? "복사됨"
                      : "프롬프트 복사"}
                  </button>
                  <button
                    disabled={isReanalyzing}
                    onClick={() => {
                      setReanalyzeInstruction(selectedRecord.instruction || "");
                      setReanalyzeOpen((open) => !open);
                    }}
                    type="button"
                  >
                    재분석
                  </button>
                </div>
              </footer>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}

function ScreenHeading(props: {
  kicker: string;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="screen-heading">
      <span>{props.kicker}</span>
      <div>
        <h1>{props.title}</h1>
        <p>{props.subtitle}</p>
      </div>
    </div>
  );
}

function Field(props: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`field ${props.className ?? ""}`}>
      <span>{props.label}</span>
      {props.children}
    </label>
  );
}
