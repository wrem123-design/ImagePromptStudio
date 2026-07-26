import { app } from "electron";
import { promises as fs } from "node:fs";
import path from "node:path";

import { isChatSession, normalizeChatContextTokenBudget } from "../shared/chat";
import type { ChatSession } from "../shared/types";

const MAX_SESSION_TITLE_LENGTH = 80;

export class ChatSessionStore {
  private readonly dataFile: string;
  private sessions: ChatSession[] = [];

  public constructor() {
    this.dataFile = path.join(app.getPath("userData"), "chat-sessions.json");
  }

  public async initialize(): Promise<void> {
    try {
      const text = await fs.readFile(this.dataFile, "utf8");
      const candidate: unknown = JSON.parse(text);
      if (Array.isArray(candidate)) {
        this.sessions = candidate.filter(isChatSession).map((session) => ({
          ...session,
          systemPrompt: session.systemPrompt?.trim() || undefined,
          contextTokenBudget: normalizeChatContextTokenBudget(
            session.contextTokenBudget,
          ),
        }));
      }
    } catch (error: unknown) {
      if (!this.isMissingFile(error)) {
        throw error;
      }
      await this.persist();
    }
  }

  public list(): ChatSession[] {
    return [...this.sessions].sort((left, right) =>
      right.updatedAt.localeCompare(left.updatedAt),
    );
  }

  public async save(session: ChatSession): Promise<ChatSession[]> {
    if (!isChatSession(session)) {
      throw new Error("대화 세션 형식이 올바르지 않습니다.");
    }
    const normalized: ChatSession = {
      ...session,
      systemPrompt: session.systemPrompt?.trim() || undefined,
      title:
        session.title.trim().slice(0, MAX_SESSION_TITLE_LENGTH) || "새 대화",
      contextTokenBudget: normalizeChatContextTokenBudget(
        session.contextTokenBudget,
      ),
    };
    const index = this.sessions.findIndex((item) => item.id === session.id);
    if (index >= 0) {
      this.sessions[index] = normalized;
    } else {
      this.sessions.push(normalized);
    }
    await this.persist();
    return this.list();
  }

  public async delete(sessionId: string): Promise<ChatSession[]> {
    this.sessions = this.sessions.filter((session) => session.id !== sessionId);
    await this.persist();
    return this.list();
  }

  private async persist(): Promise<void> {
    const temporary = `${this.dataFile}.tmp`;
    await fs.writeFile(
      temporary,
      JSON.stringify(this.sessions, null, 2),
      "utf8",
    );
    await fs.rename(temporary, this.dataFile);
  }

  private isMissingFile(error: unknown): boolean {
    return (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    );
  }
}
