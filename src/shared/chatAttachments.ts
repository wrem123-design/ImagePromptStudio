import { MAX_IMAGE_BYTES } from "./validation";

export const MAX_CHAT_ATTACHMENTS = 4;

const CHAT_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export interface ChatImageFile {
  size: number;
  type: string;
}

export interface ClipboardImageItem<T extends ChatImageFile> {
  kind: string;
  type: string;
  getAsFile(): T | null;
}

export interface ChatImageSelection<T extends ChatImageFile> {
  accepted: T[];
  rejected: boolean;
}

export function selectChatImageFiles<T extends ChatImageFile>(
  files: readonly T[],
  existingCount: number,
): ChatImageSelection<T> {
  const capacity = Math.max(0, MAX_CHAT_ATTACHMENTS - existingCount);
  const supported = files.filter(
    (file) =>
      CHAT_IMAGE_TYPES.has(file.type) &&
      file.size > 0 &&
      file.size <= MAX_IMAGE_BYTES,
  );
  const accepted = supported.slice(0, capacity);
  return {
    accepted,
    rejected: accepted.length !== files.length,
  };
}

export function clipboardImageFiles<T extends ChatImageFile>(
  items: readonly ClipboardImageItem<T>[],
): T[] {
  return items.flatMap((item) => {
    if (item.kind !== "file" || !item.type.startsWith("image/")) {
      return [];
    }
    const file = item.getAsFile();
    return file ? [file] : [];
  });
}

export function workbenchClipboardImageFiles<T extends ChatImageFile>(
  isWorkbenchActive: boolean,
  items: readonly ClipboardImageItem<T>[],
): T[] {
  return isWorkbenchActive ? clipboardImageFiles(items) : [];
}
