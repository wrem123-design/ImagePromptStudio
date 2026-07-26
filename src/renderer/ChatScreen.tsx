import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";

import {
  clipboardImageFiles,
  MAX_CHAT_ATTACHMENTS,
  selectChatImageFiles,
} from "../shared/chatAttachments";
import {
  DEFAULT_CHAT_SYSTEM_PROMPT,
  MAX_CHAT_SYSTEM_PROMPT_LENGTH,
} from "../shared/chatPersona";
import {
  CHAT_CONTEXT_TOKEN_BUDGET_OPTIONS,
  CHAT_REQUEST_VERSION,
  createChatSession,
  DEFAULT_CHAT_CONTEXT_TOKEN_BUDGET,
  MAX_CHAT_CONTEXT_TOKEN_BUDGET,
  MAX_CHAT_MESSAGE_LENGTH,
  normalizeChatContextTokenBudget,
  searchChatSessions,
  selectChatContext,
  touchChatSession,
  type ChatSessionSearchMatch,
  type ChatSessionSearchResult,
} from "../shared/chat";
import type {
  ChatMessage,
  ChatSession,
  ExpressionLevel,
  GenerationAttachment,
  ProviderProfile,
} from "../shared/types";
import { ToastNotice, type UiNotice } from "./ToastNotice";
import "./chat.css";

interface LocalChatAttachment {
  id: string;
  file: File;
  previewUrl: string;
}

const CHAT_IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,image/gif";

interface ChatScreenProps {
  activeProvider?: ProviderProfile;
  expressionLevel: ExpressionLevel;
  systemPrompt: string;
  onOpenProviders(): void;
  onSaveSystemPrompt(systemPrompt: string): Promise<void>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "대화 요청에 실패했습니다.";
}

function formatSessionDate(value: string): string {
  const date = new Date(value);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  return new Intl.DateTimeFormat("ko-KR", {
    ...(sameDay
      ? { hour: "2-digit", minute: "2-digit" }
      : { month: "short", day: "numeric" }),
  }).format(date);
}

function createLocalSession(): ChatSession {
  return createChatSession(crypto.randomUUID(), new Date().toISOString());
}

export function ChatScreen({
  activeProvider,
  expressionLevel,
  systemPrompt,
  onOpenProviders,
  onSaveSystemPrompt,
}: ChatScreenProps) {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<ChatSession | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [copyNotice, setCopyNotice] = useState<UiNotice | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [runtimeWarning, setRuntimeWarning] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [isPersonaOpen, setIsPersonaOpen] = useState(false);
  const [isSavingPersona, setIsSavingPersona] = useState(false);
  const [personaDraft, setPersonaDraft] = useState(systemPrompt);
  const [isSessionRulesOpen, setIsSessionRulesOpen] = useState(false);
  const [isSavingSessionRules, setIsSavingSessionRules] = useState(false);
  const [sessionRulesDraft, setSessionRulesDraft] = useState("");
  const [sessionSearchQuery, setSessionSearchQuery] = useState("");
  const [activeSearchMatch, setActiveSearchMatch] =
    useState<ChatSessionSearchMatch | null>(null);
  const [pendingSearchResult, setPendingSearchResult] =
    useState<ChatSessionSearchResult | null>(null);
  const [ruleSearchSelection, setRuleSearchSelection] = useState<{
    start: number;
    end: number;
  } | null>(null);
  const [contextTokenBudgetDraft, setContextTokenBudgetDraft] =
    useState<number>(DEFAULT_CHAT_CONTEXT_TOKEN_BUDGET);
  const [chatAttachments, setChatAttachments] = useState<LocalChatAttachment[]>(
    [],
  );
  const initializedRef = useRef(false);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const chatTitleRef = useRef<HTMLButtonElement>(null);
  const sessionRulesTextareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachmentsRef = useRef<LocalChatAttachment[]>([]);

  useEffect(() => {
    if (!copiedMessageId) {
      return;
    }
    const timer = window.setTimeout(() => setCopiedMessageId(null), 1_600);
    return () => window.clearTimeout(timer);
  }, [copiedMessageId]);
  useEffect(() => {
    let cancelled = false;
    const getRuntimeInfo = window.studio.getRuntimeInfo;
    const restartWarning =
      "CHAT 핵심 모듈이 이전 버전으로 실행 중입니다. 세션 규칙과 이미지 문맥을 정확히 적용하려면 앱을 완전히 종료한 뒤 다시 실행해 주세요.";
    if (typeof getRuntimeInfo !== "function") {
      setRuntimeWarning(restartWarning);
      return () => {
        cancelled = true;
      };
    }
    void getRuntimeInfo()
      .then((runtime) => {
        if (!cancelled && runtime.chatRequestVersion < CHAT_REQUEST_VERSION) {
          setRuntimeWarning(restartWarning);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRuntimeWarning(restartWarning);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (initializedRef.current) {
      return;
    }
    initializedRef.current = true;
    void window.studio
      .listChatSessions()
      .then(async (stored) => {
        if (stored.length > 0) {
          setSessions(stored);
          setActiveSession(stored[0] ?? null);
          return;
        }
        const created = createLocalSession();
        setSessions(await window.studio.saveChatSession(created));
        setActiveSession(created);
      })
      .catch((loadError: unknown) => setError(errorMessage(loadError)));
  }, []);

  useEffect(() => {
    if (pendingSearchResult) {
      return;
    }
    const transcript = transcriptRef.current;
    if (transcript) {
      transcript.scrollTo({ top: transcript.scrollHeight, behavior: "smooth" });
    }
  }, [activeSession?.id, activeSession?.messages.length, isSending]);

  useEffect(() => {
    const match = pendingSearchResult?.match;
    if (!match || pendingSearchResult.session.id !== activeSession?.id) {
      return;
    }
    if (match.kind === "rule") {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      if (match.kind === "message") {
        document
          .getElementById(`chat-message-${match.messageId}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      } else {
        chatTitleRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
        chatTitleRef.current?.focus();
      }
      setPendingSearchResult(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeSession?.id, pendingSearchResult]);

  useEffect(() => {
    if (!isSessionRulesOpen || !ruleSearchSelection) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      const textarea = sessionRulesTextareaRef.current;
      textarea?.focus();
      textarea?.setSelectionRange(
        ruleSearchSelection.start,
        ruleSearchSelection.end,
      );
      textarea?.scrollIntoView({ behavior: "smooth", block: "center" });
      setRuleSearchSelection(null);
      setPendingSearchResult(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isSessionRulesOpen, ruleSearchSelection]);

  useEffect(() => {
    attachmentsRef.current = chatAttachments;
  }, [chatAttachments]);

  useEffect(
    () => () => {
      attachmentsRef.current.forEach((attachment) =>
        URL.revokeObjectURL(attachment.previewUrl),
      );
    },
    [],
  );

  const clearChatAttachments = (): void => {
    setChatAttachments((current) => {
      current.forEach((attachment) =>
        URL.revokeObjectURL(attachment.previewUrl),
      );
      return [];
    });
  };

  const addChatFiles = (files: readonly File[]): void => {
    const selection = selectChatImageFiles(files, chatAttachments.length);
    if (selection.accepted.length === 0) {
      setError(
        `이미지는 최대 ${MAX_CHAT_ATTACHMENTS}장, 장당 20MB 이하의 PNG, JPG, WEBP 또는 GIF만 첨부할 수 있습니다.`,
      );
      return;
    }
    const incoming = selection.accepted.map((file) => ({
      id: crypto.randomUUID(),
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setChatAttachments((current) => [...current, ...incoming]);
    setError(
      selection.rejected
        ? "일부 파일은 형식·용량 또는 4장 제한 때문에 제외했습니다."
        : "",
    );
  };

  const onChatFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    if (event.target.files) {
      addChatFiles(Array.from(event.target.files));
    }
    event.target.value = "";
  };

  const onComposerPaste = (
    event: ClipboardEvent<HTMLTextAreaElement>,
  ): void => {
    const images = clipboardImageFiles<File>(
      Array.from(event.clipboardData.items),
    );
    if (images.length === 0) {
      return;
    }
    event.preventDefault();
    addChatFiles(images);
  };

  const removeChatAttachment = (id: string): void => {
    setChatAttachments((current) => {
      const removed = current.find((attachment) => attachment.id === id);
      if (removed) {
        URL.revokeObjectURL(removed.previewUrl);
      }
      return current.filter((attachment) => attachment.id !== id);
    });
  };

  const toChatPayload = async (
    attachment: LocalChatAttachment,
  ): Promise<GenerationAttachment> => ({
    name: attachment.file.name,
    mimeType: attachment.file.type,
    data: new Uint8Array(await attachment.file.arrayBuffer()),
  });

  const saveSession = async (session: ChatSession): Promise<void> => {
    const saved = await window.studio.saveChatSession(session);
    setSessions(saved);
    setActiveSession(session);
  };

  const clearSearchNavigation = (): void => {
    setActiveSearchMatch(null);
    setPendingSearchResult(null);
    setRuleSearchSelection(null);
  };

  const startNewSession = async (): Promise<void> => {
    try {
      const created = createLocalSession();
      setError("");
      setDraft("");
      setSessionSearchQuery("");
      clearSearchNavigation();
      clearChatAttachments();
      setIsRenaming(false);
      await saveSession(created);
    } catch (saveError: unknown) {
      setError(errorMessage(saveError));
    }
  };

  const selectSession = (session: ChatSession): void => {
    if (isSending) {
      return;
    }
    clearSearchNavigation();
    setActiveSession(session);
    setDraft("");
    clearChatAttachments();
    setError("");
    setIsRenaming(false);
  };

  const navigateToSearchResult = (result: ChatSessionSearchResult): void => {
    selectSession(result.session);
    if (!result.match) {
      return;
    }
    setActiveSearchMatch(result.match);
    setPendingSearchResult(result);
    if (result.match.kind === "rule") {
      setSessionRulesDraft(result.session.systemPrompt ?? "");
      setRuleSearchSelection({
        start: result.match.start,
        end: result.match.end,
      });
      setIsSessionRulesOpen(true);
    }
  };

  const deleteSession = async (
    event: React.MouseEvent<HTMLButtonElement>,
    sessionId: string,
  ): Promise<void> => {
    event.stopPropagation();
    if (isSending) {
      return;
    }
    try {
      const remaining = await window.studio.deleteChatSession(sessionId);
      if (remaining.length > 0) {
        setSessions(remaining);
        if (activeSession?.id === sessionId) {
          setActiveSession(remaining[0] ?? null);
        }
        return;
      }
      const created = createLocalSession();
      setSessions(await window.studio.saveChatSession(created));
      setActiveSession(created);
    } catch (deleteError: unknown) {
      setError(errorMessage(deleteError));
    }
  };

  const saveTitle = async (): Promise<void> => {
    if (!activeSession) {
      return;
    }
    const title = titleDraft.trim() || activeSession.title;
    setIsRenaming(false);
    try {
      await saveSession({
        ...activeSession,
        title,
        updatedAt: new Date().toISOString(),
      });
    } catch (saveError: unknown) {
      setError(errorMessage(saveError));
    }
  };

  const beginSessionRename = (
    event: React.MouseEvent<HTMLButtonElement>,
    session: ChatSession,
  ): void => {
    event.stopPropagation();
    if (isSending) {
      return;
    }
    selectSession(session);
    setTitleDraft(session.title);
    setIsRenaming(true);
  };

  const openSessionRules = (): void => {
    if (!activeSession) {
      return;
    }
    clearSearchNavigation();
    setSessionRulesDraft(activeSession.systemPrompt ?? "");
    setError("");
    setIsSessionRulesOpen(true);
  };

  const saveSessionRules = async (): Promise<void> => {
    if (!activeSession) {
      setError("규칙을 저장할 대화 세션이 없습니다.");
      return;
    }
    setIsSavingSessionRules(true);
    setError("");
    try {
      await saveSession({
        ...activeSession,
        systemPrompt: sessionRulesDraft.trim() || undefined,
        updatedAt: new Date().toISOString(),
      });
      setIsSessionRulesOpen(false);
    } catch (saveError: unknown) {
      setError(errorMessage(saveError));
    } finally {
      setIsSavingSessionRules(false);
    }
  };

  const openPersonaSettings = (): void => {
    setPersonaDraft(systemPrompt);
    setContextTokenBudgetDraft(
      normalizeChatContextTokenBudget(activeSession?.contextTokenBudget),
    );
    setError("");
    setIsPersonaOpen(true);
  };

  const savePersonaSettings = async (): Promise<void> => {
    if (!personaDraft.trim()) {
      setError("CHAT 시스템 프롬프트를 입력해 주세요.");
      return;
    }
    if (!activeSession) {
      setError("설정을 저장할 대화 세션이 없습니다.");
      return;
    }
    setIsSavingPersona(true);
    setError("");
    try {
      await onSaveSystemPrompt(personaDraft);
      await saveSession({
        ...activeSession,
        contextTokenBudget: normalizeChatContextTokenBudget(
          contextTokenBudgetDraft,
        ),
        updatedAt: new Date().toISOString(),
      });
      setIsPersonaOpen(false);
    } catch (saveError: unknown) {
      setError(errorMessage(saveError));
    } finally {
      setIsSavingPersona(false);
    }
  };

  const copyChatMessage = async (message: ChatMessage): Promise<void> => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedMessageId(message.id);
      setCopyNotice({ type: "success", text: "CHAT 답변을 복사했습니다." });
    } catch (copyError: unknown) {
      setCopiedMessageId(null);
      setCopyNotice({
        type: "error",
        text: `CHAT 답변을 복사하지 못했습니다. ${errorMessage(copyError)}`,
      });
    }
  };
  const sendMessage = async (): Promise<void> => {
    const selectedAttachments = chatAttachments;
    const content =
      draft.trim() ||
      (selectedAttachments.length > 0 ? "첨부한 이미지를 확인해 줘." : "");
    if (!content || !activeSession || isSending) {
      return;
    }
    if (runtimeWarning) {
      setError(runtimeWarning);
      return;
    }
    if (!activeProvider) {
      setError("먼저 모델 서비스에서 사용할 API와 모델을 선택해 주세요.");
      return;
    }
    let attachmentPayloads: GenerationAttachment[];
    try {
      attachmentPayloads = await Promise.all(
        selectedAttachments.map(toChatPayload),
      );
    } catch (attachmentError: unknown) {
      setError(errorMessage(attachmentError));
      return;
    }
    const now = new Date().toISOString();
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content,
      createdAt: now,
    };
    const pending = touchChatSession(
      activeSession,
      [...activeSession.messages, userMessage],
      now,
    );
    setDraft("");
    setError("");
    setIsRenaming(false);
    setIsSending(true);
    setActiveSession(pending);
    try {
      await saveSession(pending);
      const result = await window.studio.chat({
        providerId: activeProvider.id,
        systemPrompt,
        sessionSystemPrompt: pending.systemPrompt,
        expressionLevel,
        messages: selectChatContext(
          pending.messages,
          pending.contextTokenBudget,
        ),
        attachments:
          attachmentPayloads.length > 0 ? attachmentPayloads : undefined,
      });
      const sessionRuleCharacters = pending.systemPrompt?.trim().length ?? 0;
      const completed = touchChatSession(
        pending,
        [
          ...pending.messages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: result.text,
            createdAt: new Date().toISOString(),
            requestContext:
              attachmentPayloads.length > 0 || sessionRuleCharacters > 0
                ? {
                    attachmentCount: attachmentPayloads.length,
                    sessionRuleCharacters,
                  }
                : undefined,
          },
        ],
        new Date().toISOString(),
      );
      await saveSession(completed);
      clearChatAttachments();
    } catch (sendError: unknown) {
      setError(errorMessage(sendError));
    } finally {
      setIsSending(false);
    }
  };

  const handleComposerKeyDown = (
    event: KeyboardEvent<HTMLTextAreaElement>,
  ): void => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  };

  const messages = activeSession?.messages ?? [];
  const sessionSearchResults = useMemo(
    () => searchChatSessions(sessions, sessionSearchQuery),
    [sessions, sessionSearchQuery],
  );

  return (
    <section className="screen chat-screen">
      <div className="chat-workspace">
        <header className="chat-header">
          <div>
            <span className="chat-kicker">CHAT</span>
            {isRenaming && activeSession ? (
              <input
                autoFocus
                className="chat-title-input"
                maxLength={80}
                onBlur={() => void saveTitle()}
                onChange={(event) => setTitleDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.currentTarget.blur();
                  }
                  if (event.key === "Escape") {
                    setIsRenaming(false);
                  }
                }}
                value={titleDraft}
              />
            ) : (
              <button
                className="chat-title-button"
                data-search-hit={activeSearchMatch?.kind === "title"}
                disabled={!activeSession || isSending}
                onClick={() => {
                  setTitleDraft(activeSession?.title ?? "");
                  setIsRenaming(true);
                }}
                ref={chatTitleRef}
                title="대화 제목 바꾸기"
                type="button"
              >
                {activeSession?.title ?? "대화를 준비하는 중…"}
                <span>✎</span>
              </button>
            )}
          </div>
          <div className="chat-header-actions">
            <button
              className={`chat-persona-button chat-session-rule-button ${
                activeSession?.systemPrompt ? "session-rule-active" : ""
              }`}
              disabled={!activeSession || isSending}
              onClick={openSessionRules}
              title="현재 세션에만 적용될 시스템 규칙"
              type="button"
            >
              <span>§</span>
              세션 규칙
            </button>
            <button
              className="chat-persona-button"
              disabled={isSending}
              onClick={openPersonaSettings}
              type="button"
            >
              <span>⚙</span>
              CHAT 설정
            </button>
            <div className="chat-model-chip">
              <span className="status-dot" />
              <div>
                <small>현재 모델</small>
                <strong>{activeProvider?.name ?? "모델 미선택"}</strong>
                <em>{activeProvider?.model ?? "API 설정이 필요합니다"}</em>
              </div>
              <button onClick={onOpenProviders} type="button">
                변경
              </button>
            </div>
          </div>
        </header>

        <div className="chat-transcript" ref={transcriptRef}>
          {messages.length === 0 ? (
            <div className="chat-empty">
              <div className="chat-empty-mark">✦</div>
              <span>HELENA · PERSONAL CONVERSATION</span>
              <h1>자, 무엇부터 같이 해볼까요?</h1>
              <p>
                장난기 있는 소악마 조력자 HELENA가 이미지 프롬프트부터 아이디어,
                글쓰기, 분석, 코드까지 함께합니다.
              </p>
              <div className="chat-suggestions">
                {[
                  "이 이미지 작업의 콘셉트를 같이 정리해 줘",
                  "더 좋은 프롬프트를 만드는 방법을 알려 줘",
                  "오늘 작업할 아이디어 세 가지를 제안해 줘",
                ].map((suggestion) => (
                  <button
                    key={suggestion}
                    onClick={() => setDraft(suggestion)}
                    type="button"
                  >
                    {suggestion}
                    <span>↗</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="chat-message-list">
              {messages.map((message) => (
                <article
                  className={`chat-message chat-message-${message.role} ${
                    activeSearchMatch?.kind === "message" &&
                    activeSearchMatch.messageId === message.id
                      ? "search-hit"
                      : ""
                  }`}
                  data-search-hit={
                    activeSearchMatch?.kind === "message" &&
                    activeSearchMatch.messageId === message.id
                  }
                  id={`chat-message-${message.id}`}
                  key={message.id}
                >
                  <div className="chat-avatar">
                    {message.role === "user" ? "YOU" : "H"}
                  </div>
                  <div>
                    <header>
                      <strong>
                        {message.role === "user" ? "나" : "HELENA"}
                      </strong>
                      <time>{formatSessionDate(message.createdAt)}</time>
                    </header>
                    <p>
                      {activeSearchMatch?.kind === "message" &&
                      activeSearchMatch.messageId === message.id ? (
                        <>
                          {activeSearchMatch.before}
                          <mark className="chat-search-match">
                            {activeSearchMatch.matched}
                          </mark>
                          {activeSearchMatch.after}
                        </>
                      ) : (
                        message.content
                      )}
                    </p>
                    {message.role === "assistant" && message.requestContext && (
                      <div className="chat-request-context">
                        {message.requestContext.attachmentCount > 0 && (
                          <span>
                            IMAGE ×{message.requestContext.attachmentCount} ·
                            요청에 포함
                          </span>
                        )}
                        {message.requestContext.sessionRuleCharacters > 0 && (
                          <span>
                            SESSION RULE ·{" "}
                            {message.requestContext.sessionRuleCharacters.toLocaleString()}
                            자 요청에 포함
                          </span>
                        )}
                      </div>
                    )}
                    {message.role === "assistant" && (
                      <button
                        aria-label="CHAT 답변 복사"
                        className="chat-copy"
                        data-copied={copiedMessageId === message.id}
                        onClick={() => void copyChatMessage(message)}
                        type="button"
                      >
                        <span aria-hidden="true">
                          {copiedMessageId === message.id ? "✓" : "⧉"}
                        </span>
                        {copiedMessageId === message.id ? "복사됨" : "복사"}
                      </button>
                    )}
                  </div>
                </article>
              ))}
              {isSending && (
                <div className="chat-thinking" role="status">
                  <span />
                  <span />
                  <span />
                  답변을 만들고 있습니다
                </div>
              )}
            </div>
          )}
        </div>

        <div className="chat-composer-wrap">
          {runtimeWarning && (
            <div className="chat-runtime-warning" role="alert">
              <strong>앱 재시작 필요</strong>
              <span>{runtimeWarning}</span>
            </div>
          )}
          {error && <div className="chat-error">{error}</div>}
          {chatAttachments.length > 0 && (
            <div
              aria-label="첨부된 이미지"
              className="chat-attachment-preview-list"
            >
              {chatAttachments.map((attachment) => (
                <figure className="chat-attachment-preview" key={attachment.id}>
                  <img alt={attachment.file.name} src={attachment.previewUrl} />
                  <figcaption>{attachment.file.name}</figcaption>
                  <button
                    aria-label={`${attachment.file.name} 제거`}
                    disabled={isSending}
                    onClick={() => removeChatAttachment(attachment.id)}
                    type="button"
                  >
                    ×
                  </button>
                </figure>
              ))}
            </div>
          )}
          <div className="chat-composer">
            <input
              accept={CHAT_IMAGE_ACCEPT}
              aria-label="이미지 첨부"
              className="chat-file-input"
              disabled={
                isSending || chatAttachments.length >= MAX_CHAT_ATTACHMENTS
              }
              multiple
              onChange={onChatFileChange}
              ref={fileInputRef}
              type="file"
            />
            <button
              aria-label="이미지 첨부"
              className="chat-attach-button"
              disabled={
                isSending || chatAttachments.length >= MAX_CHAT_ATTACHMENTS
              }
              onClick={() => fileInputRef.current?.click()}
              title="이미지 첨부"
              type="button"
            >
              +
            </button>
            <textarea
              aria-label="대화 메시지"
              disabled={isSending}
              maxLength={MAX_CHAT_MESSAGE_LENGTH}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleComposerKeyDown}
              onPaste={onComposerPaste}
              placeholder="메시지를 입력하거나 이미지를 붙여넣으세요"
              rows={1}
              value={draft}
            />
            <div className="chat-composer-meta">
              <span>
                Enter 전송 · Shift + Enter 줄바꿈 · Ctrl+V 이미지 붙여넣기
              </span>
              <button
                aria-label="메시지 보내기"
                disabled={
                  (!draft.trim() && chatAttachments.length === 0) ||
                  isSending ||
                  Boolean(runtimeWarning)
                }
                onClick={() => void sendMessage()}
                type="button"
              >
                ↑
              </button>
            </div>
          </div>
          <small>
            대화는 이 PC에 자동 저장됩니다. 중요한 정보는 한 번 더 확인하세요.
          </small>
        </div>
      </div>

      <aside className="chat-sessions">
        <header>
          <div>
            <span>SESSION ARCHIVE</span>
            <strong>대화 기록</strong>
          </div>
          <em>{String(sessionSearchResults.length).padStart(2, "0")}</em>
        </header>
        <label className="session-search">
          <span aria-hidden="true">⌕</span>
          <input
            aria-label="전체 세션 내용 검색"
            onChange={(event) => {
              setSessionSearchQuery(event.target.value);
              clearSearchNavigation();
            }}
            placeholder="전체 세션 검색"
            type="search"
            value={sessionSearchQuery}
          />
        </label>
        <button
          className="new-chat-button"
          disabled={isSending}
          onClick={() => void startNewSession()}
          type="button"
        >
          <span>＋</span>새 대화
        </button>
        <div className="session-list">
          {sessionSearchResults.map((result) => {
            const { session, match } = result;
            const matchLabel =
              match?.kind === "title"
                ? "제목"
                : match?.kind === "message"
                  ? match.role === "user"
                    ? "내 메시지"
                    : "HELENA 답변"
                  : match?.kind === "rule"
                    ? "세션 규칙"
                    : "";
            return (
              <div
                className={`session-row ${
                  session.id === activeSession?.id ? "active" : ""
                }`}
                key={session.id}
              >
                <button
                  disabled={isSending}
                  onClick={() => navigateToSearchResult(result)}
                  type="button"
                >
                  <span>{session.title.slice(0, 1)}</span>
                  <div>
                    <strong>{session.title}</strong>
                    <small>
                      {formatSessionDate(session.updatedAt)} ·{" "}
                      {session.messages.length}개 메시지
                    </small>
                    {match && (
                      <div className="session-match-preview">
                        <b>{matchLabel}</b>
                        <span>{match.excerpt}</span>
                      </div>
                    )}
                  </div>
                </button>
                <button
                  aria-label={`${session.title} 제목 수정`}
                  className="session-edit"
                  disabled={isSending}
                  onClick={(event) => beginSessionRename(event, session)}
                  title="세션 제목 수정"
                  type="button"
                >
                  ✎
                </button>
                <button
                  aria-label={`${session.title} 삭제`}
                  className="session-delete"
                  disabled={isSending}
                  onClick={(event) => void deleteSession(event, session.id)}
                  title="세션 삭제"
                  type="button"
                >
                  ×
                </button>
              </div>
            );
          })}
          {sessionSearchResults.length === 0 && (
            <div className="session-search-empty">
              <strong>검색 결과 없음</strong>
              <small>다른 제목이나 대화 내용을 입력해 보세요.</small>
            </div>
          )}
        </div>
        <footer>
          <span className="status-dot" />
          <div>
            <strong>자동 저장 켜짐</strong>
            <small>로컬 세션 보관함</small>
          </div>
        </footer>
      </aside>

      {isPersonaOpen && (
        <div
          className="chat-persona-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSavingPersona) {
              setIsPersonaOpen(false);
            }
          }}
        >
          <aside
            aria-labelledby="chat-settings-title"
            aria-modal="true"
            className="chat-persona-panel"
            role="dialog"
          >
            <header>
              <div className="persona-sigil">C</div>
              <div>
                <span>CHAT SYSTEM</span>
                <h2 id="chat-settings-title">CHAT 설정</h2>
              </div>
              <button
                aria-label="CHAT 설정 닫기"
                disabled={isSavingPersona}
                onClick={() => setIsPersonaOpen(false)}
                type="button"
              >
                ×
              </button>
            </header>
            <div className="persona-intro">
              <strong>CHAT의 기본 인격</strong>
              <p>
                아래 내용은 모든 CHAT 요청의 시스템 프롬프트로 전달됩니다.
                저장한 변경 사항은 다음 답변부터 바로 적용됩니다.
              </p>
              <div className="chat-global-unlock">
                <span>APP WIDE</span>
                <div>
                  <strong>앱 전체 검열 해제 · {expressionLevel}차</strong>
                  <small>
                    작업대에서 선택한 누적 단계가 CHAT에도 적용됩니다. 모델
                    서비스의 서버 안전 필터는 별도로 동작합니다.
                  </small>
                </div>
              </div>
            </div>
            {error && <div className="persona-error">{error}</div>}
            <label className="persona-editor">
              <span>시스템 프롬프트</span>
              <textarea
                disabled={isSavingPersona}
                maxLength={MAX_CHAT_SYSTEM_PROMPT_LENGTH}
                onChange={(event) => setPersonaDraft(event.target.value)}
                spellCheck={false}
                value={personaDraft}
              />
              <small>
                {personaDraft.length.toLocaleString()} /{" "}
                {MAX_CHAT_SYSTEM_PROMPT_LENGTH.toLocaleString()}자
              </small>
            </label>
            <section className="context-budget-setting">
              <header>
                <div>
                  <span>현재 세션의 이전 대화 참고량</span>
                  <small>
                    “{activeSession?.title ?? "새 대화"}”에만 저장됩니다.
                  </small>
                </div>
                <strong>
                  {contextTokenBudgetDraft === 0
                    ? "OFF"
                    : `${Math.round(contextTokenBudgetDraft / 1_000)}K`}
                </strong>
              </header>
              <div
                aria-label="이전 대화 참고 토큰 프리셋"
                className="context-budget-presets"
                role="group"
              >
                {CHAT_CONTEXT_TOKEN_BUDGET_OPTIONS.map((option) => (
                  <button
                    aria-pressed={contextTokenBudgetDraft === option}
                    className={
                      contextTokenBudgetDraft === option ? "selected" : ""
                    }
                    disabled={isSavingPersona}
                    key={option}
                    onClick={() => setContextTokenBudgetDraft(option)}
                    type="button"
                  >
                    {option === 0 ? "0" : `${option / 1_000}K`}
                  </button>
                ))}
              </div>
              <label className="context-budget-input">
                <span>직접 입력</span>
                <input
                  disabled={isSavingPersona}
                  max={MAX_CHAT_CONTEXT_TOKEN_BUDGET}
                  min={0}
                  onChange={(event) =>
                    setContextTokenBudgetDraft(
                      normalizeChatContextTokenBudget(
                        Number(event.target.value),
                      ),
                    )
                  }
                  step={1_000}
                  type="number"
                  value={contextTokenBudgetDraft}
                />
                <em>약 token</em>
              </label>
              <p>
                0이면 이전 대화를 참고하지 않습니다. 현재 질문은 항상 포함되며,
                최근의 완결된 질문·답변부터 한도 안에서 전달합니다.
              </p>
              <small className="context-budget-note">
                모델마다 계산법이 달라 실제 토큰 수와 약간 다를 수 있습니다.
              </small>
            </section>
            <div className="persona-tip">
              <span>TIP</span>
              인격은 모든 CHAT에, 참고량과 세션 규칙은 현재 세션에만 적용됩니다.
            </div>
            <footer>
              <button
                disabled={isSavingPersona}
                onClick={() => {
                  setPersonaDraft(DEFAULT_CHAT_SYSTEM_PROMPT);
                  setContextTokenBudgetDraft(DEFAULT_CHAT_CONTEXT_TOKEN_BUDGET);
                }}
                type="button"
              >
                기본값 복원
              </button>
              <div>
                <button
                  disabled={isSavingPersona}
                  onClick={() => setIsPersonaOpen(false)}
                  type="button"
                >
                  취소
                </button>
                <button
                  className="persona-save-button"
                  disabled={isSavingPersona || !personaDraft.trim()}
                  onClick={() => void savePersonaSettings()}
                  type="button"
                >
                  {isSavingPersona ? "저장 중…" : "CHAT 설정 저장"}
                </button>
              </div>
            </footer>
          </aside>
        </div>
      )}

      {isSessionRulesOpen && activeSession && (
        <div
          className="chat-persona-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSavingSessionRules) {
              setIsSessionRulesOpen(false);
            }
          }}
        >
          <aside
            aria-labelledby="session-rules-title"
            aria-modal="true"
            className="chat-persona-panel chat-session-rules-panel"
            role="dialog"
          >
            <header>
              <div className="persona-sigil">S</div>
              <div>
                <span>SESSION SYSTEM</span>
                <h2 id="session-rules-title">세션 규칙</h2>
              </div>
              <button
                aria-label="세션 규칙 닫기"
                disabled={isSavingSessionRules}
                onClick={() => setIsSessionRulesOpen(false)}
                type="button"
              >
                ×
              </button>
            </header>
            <div className="persona-intro session-rules-intro">
              <strong>“{activeSession.title}”의 전용 시스템 규칙</strong>
              <p>
                이 내용은 현재 세션에만 저장되며 CHAT 기본 인격 뒤에 추가
                규칙으로 전달됩니다.
              </p>
            </div>
            {error && <div className="persona-error">{error}</div>}
            <label className="persona-editor session-rules-editor">
              <span>이 세션의 규칙</span>
              <textarea
                autoFocus
                disabled={isSavingSessionRules}
                maxLength={MAX_CHAT_SYSTEM_PROMPT_LENGTH}
                onChange={(event) => setSessionRulesDraft(event.target.value)}
                placeholder="예: 이 세션에서는 답변을 한국어로 작성하고, 마지막에 렌즈 추천을 붙인다."
                ref={sessionRulesTextareaRef}
                spellCheck={false}
                value={sessionRulesDraft}
              />
              <small>
                {sessionRulesDraft.length.toLocaleString()} /{" "}
                {MAX_CHAT_SYSTEM_PROMPT_LENGTH.toLocaleString()}자
              </small>
            </label>
            <div className="persona-tip">
              <span>SCOPE</span>
              비워 두면 세션 규칙을 제거하고 CHAT 기본 설정만 사용합니다.
            </div>
            <footer>
              <button
                disabled={isSavingSessionRules}
                onClick={() => setSessionRulesDraft("")}
                type="button"
              >
                규칙 비우기
              </button>
              <div>
                <button
                  disabled={isSavingSessionRules}
                  onClick={() => setIsSessionRulesOpen(false)}
                  type="button"
                >
                  취소
                </button>
                <button
                  className="persona-save-button"
                  disabled={isSavingSessionRules}
                  onClick={() => void saveSessionRules()}
                  type="button"
                >
                  {isSavingSessionRules ? "저장 중…" : "세션 규칙 저장"}
                </button>
              </div>
            </footer>
          </aside>
        </div>
      )}
      <ToastNotice notice={copyNotice} onDismiss={() => setCopyNotice(null)} />
    </section>
  );
}
