import type { GenerationAttachment } from "./types";

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

const SUPPORTED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export function validateGenerationAttachments(
  attachments: GenerationAttachment[],
): void {
  if (attachments.length === 0) {
    throw new Error("분석할 이미지를 하나 이상 첨부해 주세요.");
  }
  if (attachments.length > 4) {
    throw new Error("이미지는 최대 4장까지 첨부할 수 있습니다.");
  }
  for (const attachment of attachments) {
    if (!SUPPORTED_IMAGE_TYPES.has(attachment.mimeType)) {
      throw new Error(`지원하지 않는 이미지 형식입니다: ${attachment.mimeType}`);
    }
    if (attachment.data.byteLength === 0) {
      throw new Error(`${attachment.name} 이미지가 비어 있습니다.`);
    }
    if (attachment.data.byteLength > MAX_IMAGE_BYTES) {
      throw new Error(`${attachment.name} 이미지가 20MB 제한을 초과했습니다.`);
    }
  }
}

export function validateCerebrasAttachments(
  attachments: GenerationAttachment[],
): void {
  const unsupported = attachments.find(
    (attachment) =>
      attachment.mimeType !== "image/png" &&
      attachment.mimeType !== "image/jpeg",
  );
  if (unsupported) {
    throw new Error(
      "Cerebras Cloud 이미지 분석은 현재 PNG와 JPEG 형식만 지원합니다.",
    );
  }
  const totalBytes = attachments.reduce(
    (total, attachment) => total + attachment.data.byteLength,
    0,
  );
  if (totalBytes > 10 * 1024 * 1024) {
    throw new Error(
      "Cerebras Cloud 이미지 분석은 요청당 이미지 총 10MB까지 지원합니다.",
    );
  }
}
