import { findTextSearchMatch } from "./textSearch";

export const GALLERY_PAGE_SIZE = 24;

export interface PromptGalleryRecord {
  prompt: string;
}
export const findPromptSearchMatch = findTextSearchMatch;

export function shouldLoadMoreGallery(
  isGalleryActive: boolean,
  hasMore: boolean,
  hasScrolled: boolean,
  isNearBottom: boolean,
): boolean {
  return isGalleryActive && hasMore && hasScrolled && isNearBottom;
}

export function filterGalleryByPrompt<T extends PromptGalleryRecord>(
  records: readonly T[],
  query: string,
): T[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) {
    return [...records];
  }
  return records.filter((record) =>
    record.prompt.toLocaleLowerCase().includes(normalizedQuery),
  );
}

export function visibleGalleryRecords<T>(
  records: readonly T[],
  visibleCount: number,
): T[] {
  return records.slice(0, Math.max(0, visibleCount));
}

export function nextGalleryVisibleCount(
  currentCount: number,
  totalCount: number,
): number {
  return Math.min(totalCount, currentCount + GALLERY_PAGE_SIZE);
}
