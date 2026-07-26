import {
  app,
  BrowserWindow,
  ipcMain,
  net,
  protocol,
  type IpcMainInvokeEvent,
} from "electron";
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { CHAT_REQUEST_VERSION, isChatRequest } from "../shared/chat";
import type {
  ChatSession,
  CreateGalleryRecordInput,
  GenerationRequest,
  ProviderProfileInput,
  ReanalyzeGalleryRequest,
  StudioSettings,
} from "../shared/types";
import { validateGenerationAttachments } from "../shared/validation";
import { ChatSessionStore } from "./chatStore";
import { ProviderClient } from "./providers/client";
import { StudioStore } from "./store";

protocol.registerSchemesAsPrivileged([
  {
    scheme: "studio-image",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      bypassCSP: false,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let store: StudioStore;
let chatStore: ChatSessionStore;
let providerClient: ProviderClient;

function resolveAppIcon(): string {
  const candidates = [
    path.join(__dirname, "../../build/icon.ico"),
    path.join(__dirname, "../../build/icon.png"),
    path.join(process.resourcesPath, "build/icon.ico"),
    path.join(app.getAppPath(), "build/icon.ico"),
    path.join(app.getAppPath(), "build/icon.png"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0] ?? "";
}

function createWindow(): void {
  const iconPath = resolveAppIcon();
  mainWindow = new BrowserWindow({
    show: process.env.IPS_HEADLESS !== "1",
    width: 1480,
    height: 940,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: "#11120f",
    ...(iconPath ? { icon: iconPath } : {}),
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#11120f",
      symbolColor: "#d8d4c8",
      height: 44,
    },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      offscreen: process.env.IPS_HEADLESS === "1",
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    const allowed =
      url.startsWith("file://") || url.startsWith("http://127.0.0.1:5282");
    if (!allowed) {
      event.preventDefault();
    }
  });

  if (process.argv.includes("--dev-server")) {
    void mainWindow.loadURL("http://127.0.0.1:5282");
  } else {
    void mainWindow.loadFile(path.join(__dirname, "../../dist/index.html"));
  }
}

function ensureObject(value: unknown, label: string): object {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} 형식이 올바르지 않습니다.`);
  }
  return value;
}

function ensureString(value: unknown, label: string): string {
  if (typeof value !== "string") {
    throw new Error(`${label} 형식이 올바르지 않습니다.`);
  }
  return value;
}

function registerIpc(): void {
  ipcMain.handle("settings:get", (): StudioSettings => store.getSettings());
  ipcMain.handle(
    "settings:save",
    (_event: IpcMainInvokeEvent, value: unknown): Promise<StudioSettings> => {
      ensureObject(value, "설정");
      return store.saveSettings(value as StudioSettings);
    },
  );
  ipcMain.handle("app:runtime-info", () => ({
    chatRequestVersion: CHAT_REQUEST_VERSION,
  }));
  ipcMain.handle(
    "providers:save",
    (_event: IpcMainInvokeEvent, value: unknown): Promise<StudioSettings> => {
      ensureObject(value, "프로바이더");
      return store.saveProvider(value as ProviderProfileInput);
    },
  );
  ipcMain.handle(
    "providers:delete",
    (_event: IpcMainInvokeEvent, value: unknown): Promise<StudioSettings> =>
      store.deleteProvider(ensureString(value, "프로바이더 ID")),
  );
  ipcMain.handle(
    "providers:list-models",
    (_event: IpcMainInvokeEvent, value: unknown) =>
      providerClient.listModels(ensureString(value, "프로바이더 ID")),
  );
  ipcMain.handle(
    "generation:create",
    (_event: IpcMainInvokeEvent, value: unknown) => {
      ensureObject(value, "생성 요청");
      return providerClient.generate(value as GenerationRequest);
    },
  );
  ipcMain.handle("chat:send", (_event: IpcMainInvokeEvent, value: unknown) => {
    if (!isChatRequest(value)) {
      throw new Error("대화 요청 형식이 올바르지 않습니다.");
    }
    return providerClient.chat(value);
  });
  ipcMain.handle("chat:list", () => chatStore.list());
  ipcMain.handle("chat:save", (_event: IpcMainInvokeEvent, value: unknown) => {
    ensureObject(value, "대화 세션");
    return chatStore.save(value as ChatSession);
  });
  ipcMain.handle("chat:delete", (_event: IpcMainInvokeEvent, value: unknown) =>
    chatStore.delete(ensureString(value, "대화 세션 ID")),
  );
  ipcMain.handle("gallery:list", () => store.listGallery());
  ipcMain.handle(
    "gallery:create",
    (_event: IpcMainInvokeEvent, value: unknown) => {
      ensureObject(value, "갤러리 항목");
      const input = value as CreateGalleryRecordInput;
      validateGenerationAttachments([input.image]);
      return store.createGalleryRecord(input);
    },
  );
  ipcMain.handle(
    "gallery:reanalyze",
    async (_event: IpcMainInvokeEvent, value: unknown) => {
      ensureObject(value, "재분석 요청");
      const input = value as ReanalyzeGalleryRequest;
      if (!input.recordId || typeof input.recordId !== "string") {
        throw new Error("갤러리 ID가 올바르지 않습니다.");
      }
      if (typeof input.instruction !== "string") {
        throw new Error("재분석 지시 형식이 올바르지 않습니다.");
      }
      if (!input.providerId || typeof input.providerId !== "string") {
        throw new Error("프로바이더 ID가 올바르지 않습니다.");
      }
      if (
        typeof input.promptComposition !== "object" ||
        input.promptComposition === null
      ) {
        throw new Error("분석 구성 형식이 올바르지 않습니다.");
      }
      const image = await store.readGalleryImage(input.recordId);
      validateGenerationAttachments([image]);
      const generated = await providerClient.generate({
        providerId: input.providerId,
        instruction: input.instruction,
        attachments: [image],
        promptComposition: input.promptComposition,
      });
      return store.updateGalleryRecord({
        recordId: input.recordId,
        prompt: generated.text,
        instruction: input.instruction,
        providerName: generated.providerName,
        model: generated.model,
      });
    },
  );
  ipcMain.handle(
    "gallery:delete",
    (_event: IpcMainInvokeEvent, value: unknown) =>
      store.deleteGalleryRecord(ensureString(value, "갤러리 ID")),
  );
}

app.whenReady().then(async () => {
  if (process.platform === "win32") {
    app.setAppUserModelId("local.imageprompt.studio");
  }
  store = new StudioStore();
  await store.initialize();
  chatStore = new ChatSessionStore();
  await chatStore.initialize();
  providerClient = new ProviderClient(store);
  registerIpc();

  protocol.handle("studio-image", (request) => {
    const url = new URL(request.url);
    const filename = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    const imagePath = store.resolveImagePath(filename);
    if (!imagePath) {
      return new Response("Not found", { status: 404 });
    }
    return net.fetch(pathToFileURL(imagePath).toString());
  });

  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
