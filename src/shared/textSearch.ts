export interface TextSearchMatch {
  start: number;
  end: number;
  before: string;
  matched: string;
  after: string;
}

/** Finds the first trimmed, case-insensitive match while preserving source text. */
export function findTextSearchMatch(
  text: string,
  query: string,
): TextSearchMatch | null {
  const normalizedQuery = query.trim();
  if (!normalizedQuery) {
    return null;
  }
  const start = text
    .toLocaleLowerCase()
    .indexOf(normalizedQuery.toLocaleLowerCase());
  if (start < 0) {
    return null;
  }
  const end = start + normalizedQuery.length;
  return {
    start,
    end,
    before: text.slice(0, start),
    matched: text.slice(start, end),
    after: text.slice(end),
  };
}

export function searchMatchExcerpt(
  text: string,
  match: TextSearchMatch,
  maximumLength = 74,
): string {
  const contextLength = Math.max(
    12,
    Math.floor((maximumLength - match.matched.length) / 2),
  );
  const start = Math.max(0, match.start - contextLength);
  const end = Math.min(text.length, match.end + contextLength);
  return `${start > 0 ? "…" : ""}${text
    .slice(start, end)
    .replace(/\s+/g, " ")
    .trim()}${end < text.length ? "…" : ""}`;
}
