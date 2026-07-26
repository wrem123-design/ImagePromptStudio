import { contextBridge, ipcRenderer } from "electron";

import type {
  ChatRequest,
  ChatSession,
  CreateGalleryRecordInput,
  GalleryRecord,
  GenerationRequest,
  GenerationResult,
  ModelListResult,
  ProviderProfileInput,
  ReanalyzeGalleryRequest,
  StudioApi,
  StudioRuntimeInfo,
  StudioSettings,
} from "../shared/types";

const api: StudioApi = {
  getRuntimeInfo: () =>
    ipcRenderer.invoke("app:runtime-info") as Promise<StudioRuntimeInfo>,
  getSettings: () =>
    ipcRenderer.invoke("settings:get") as Promise<StudioSettings>,
  saveSettings: (settings: StudioSettings) =>
    ipcRenderer.invoke("settings:save", settings) as Promise<StudioSettings>,
  saveProvider: (profile: ProviderProfileInput) =>
    ipcRenderer.invoke("providers:save", profile) as Promise<StudioSettings>,
  deleteProvider: (providerId: string) =>
    ipcRenderer.invoke(
      "providers:delete",
      providerId,
    ) as Promise<StudioSettings>,
  listModels: (providerId: string) =>
    ipcRenderer.invoke(
      "providers:list-models",
      providerId,
    ) as Promise<ModelListResult>,
  generate: (request: GenerationRequest) =>
    ipcRenderer.invoke(
      "generation:create",
      request,
    ) as Promise<GenerationResult>,
  chat: (request: ChatRequest) =>
    ipcRenderer.invoke("chat:send", request) as Promise<GenerationResult>,
  listChatSessions: () =>
    ipcRenderer.invoke("chat:list") as Promise<ChatSession[]>,
  saveChatSession: (session: ChatSession) =>
    ipcRenderer.invoke("chat:save", session) as Promise<ChatSession[]>,
  deleteChatSession: (sessionId: string) =>
    ipcRenderer.invoke("chat:delete", sessionId) as Promise<ChatSession[]>,
  listGallery: () =>
    ipcRenderer.invoke("gallery:list") as Promise<GalleryRecord[]>,
  createGalleryRecord: (input: CreateGalleryRecordInput) =>
    ipcRenderer.invoke("gallery:create", input) as Promise<GalleryRecord>,
  reanalyzeGalleryRecord: (request: ReanalyzeGalleryRequest) =>
    ipcRenderer.invoke("gallery:reanalyze", request) as Promise<GalleryRecord>,
  deleteGalleryRecord: (recordId: string) =>
    ipcRenderer.invoke("gallery:delete", recordId) as Promise<GalleryRecord[]>,
};

contextBridge.exposeInMainWorld("studio", api);
