import { type MouseEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type {
  CopilotChatMessage,
  CopilotConversationSummary,
  Project,
} from "@autoops/shared-types";
import { ApiError, aiApi, projectApi, type AiServiceHealth } from "@/lib/api";
import { MarkdownRenderer } from "@/components/ui/MarkdownRenderer";
import { formatRelative } from "@/lib/utils";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  FileCode2,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  User as UserIcon,
  History,
  AlertCircle,
} from "lucide-react";

const SUGGESTED_QUESTIONS = [
  "Explain my project architecture.",
  "Why did my Docker build fail?",
  "Explain my Kubernetes deployment configuration.",
  "How can I improve my CI/CD pipeline?",
  "Identify potential DevOps configuration issues.",
];

export function CopilotPage() {
  const [params] = useSearchParams();
  const initialProjectId = params.get("project") ?? "";

  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(initialProjectId);
  const [conversations, setConversations] = useState<CopilotConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CopilotChatMessage[]>([]);

  const [input, setInput] = useState("");
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [serviceHealth, setServiceHealth] = useState<AiServiceHealth | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  useEffect(() => {
    projectApi
      .list()
      .then((list) => {
        setProjects(list);
        if (!initialProjectId && list.length > 0) {
          setSelectedProjectId(list[0].id);
        }
      })
      .catch(() => {
        setProjects([]);
      })
      .finally(() => setLoadingProjects(false));
  }, [initialProjectId]);

  async function refreshConversations() {
    try {
      const list = await aiApi.listConversations();
      setConversations(list);
    } catch {
      // Keep current list on transient failure
    }
  }

  useEffect(() => {
    refreshConversations();
  }, []);

  useEffect(() => {
    let active = true;
    const refreshHealth = async () => {
      try {
        const health = await aiApi.health();
        if (active) setServiceHealth(health);
      } catch {
        if (active) setServiceHealth(null);
      }
    };

    void refreshHealth();
    const interval = window.setInterval(refreshHealth, 30_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  async function handleSelectConversation(id: string) {
    setErrorMessage(null);
    setErrorCode(null);
    setLoadingHistory(true);
    try {
      const detail = await aiApi.getConversation(id);
      setActiveConversationId(detail.conversation.id);
      setMessages(detail.messages);
      if (detail.conversation.projectId) {
        setSelectedProjectId(detail.conversation.projectId);
      }
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorCode(err.code);
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Failed to load conversation history.");
      }
    } finally {
      setLoadingHistory(false);
    }
  }

  async function handleDeleteConversation(id: string, e: MouseEvent) {
    e.stopPropagation();
    try {
      await aiApi.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        setActiveConversationId(null);
        setMessages([]);
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Could not delete conversation.");
    }
  }

  function handleNewConversation() {
    setActiveConversationId(null);
    setMessages([]);
    setErrorMessage(null);
    setErrorCode(null);
  }

  async function submitMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setErrorMessage(null);
    setErrorCode(null);
    setSending(true);

    const optimisticUserMsg: CopilotChatMessage = {
      id: `temp-user-${Date.now()}`,
      conversationId: activeConversationId ?? "pending",
      role: "user",
      content: trimmed,
      relevantFiles: [],
      suggestedActions: [],
      warnings: [],
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUserMsg]);
    setInput("");

    try {
      const res = await aiApi.chat({
        projectId: selectedProjectId || null,
        conversationId: activeConversationId,
        userMessage: trimmed,
      });

      setActiveConversationId(res.conversationId);
      const assistantMsg: CopilotChatMessage = {
        id: res.messageId,
        conversationId: res.conversationId,
        role: "assistant",
        content: res.answer,
        relevantFiles: res.relevantFiles,
        suggestedActions: res.suggestedActions,
        warnings: res.warnings,
        model: res.model,
        createdAt: res.createdAt,
      };

      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === optimisticUserMsg.id ? { ...m, conversationId: res.conversationId } : m,
        ),
        assistantMsg,
      ]);

      await refreshConversations();
    } catch (err: unknown) {
      // Remove optimistic message on failure and restore input so the user can retry
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
      setInput(trimmed);

      if (err instanceof ApiError) {
        setErrorCode(err.code);
        setErrorMessage(err.message);
      } else {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to reach the AI Copilot service.",
        );
      }
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitMessage(input);
    }
  }

  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[560px] flex-col gap-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="page-title flex items-center gap-2.5">
            <Sparkles className="h-6 w-6 text-brand" />
            AI DevOps Copilot
          </h1>
          <p className="page-subtitle">
            Ask technical questions grounded in your repository, infrastructure artifacts, and deployment history.
          </p>
          <p
            className={`mt-2 text-xs ${
              !serviceHealth
                ? "text-rose-400"
                : serviceHealth.status !== "ok" ||
                    !serviceHealth.openai_configured ||
                    serviceHealth.vector_store_status !== "ok"
                  ? "text-amber-400"
                  : "text-emerald-400"
            }`}
            role="status"
          >
            {!serviceHealth
              ? "AI service unavailable"
              : serviceHealth.status !== "ok" ||
                  !serviceHealth.openai_configured ||
                  serviceHealth.vector_store_status !== "ok"
                ? `AI service degraded · LLM ${
                    serviceHealth.openai_configured ? "configured" : "not configured"
                  } · vector store ${serviceHealth.vector_store_status}`
                : `AI service operational · ${serviceHealth.model}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs">
            <span className="sr-only">Target project</span>
            <select
              className="input-field min-w-[14rem]"
              value={selectedProjectId}
              disabled={loadingProjects || sending}
              onChange={(e) => setSelectedProjectId(e.target.value)}
            >
              <option value="">General DevOps (No Project)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.analysisStatus})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={handleNewConversation}
            className="btn-secondary"
            disabled={sending}
          >
            <MessageSquarePlus className="h-4 w-4" />
            New Chat
          </button>
        </div>
      </header>

      {selectedProject && (
        <div className="panel flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">{selectedProject.name}</span>
            <span className="text-ink-subtle">·</span>
            <span className="font-mono text-ink-muted">
              {selectedProject.owner}/{selectedProject.repositoryName}
            </span>
            {selectedProject.detectedLanguages.slice(0, 4).map((lang) => (
              <span
                key={lang}
                className="rounded-md bg-brand/15 px-2 py-0.5 font-medium text-brand"
              >
                {lang}
              </span>
            ))}
            {selectedProject.detectedFrameworks.slice(0, 4).map((fw) => (
              <span
                key={fw}
                className="rounded-md bg-surface-overlay px-2 py-0.5 text-ink-muted"
              >
                {fw}
              </span>
            ))}
          </div>
          <span className="text-ink-subtle">
            Analysis: <strong className="text-ink">{selectedProject.analysisStatus}</strong>
          </span>
        </div>
      )}

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-12">
        {/* Conversation history sidebar */}
        <aside className="panel panel-dark-shadow flex min-h-0 flex-col overflow-hidden lg:col-span-3">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
              <History className="h-3.5 w-3.5" />
              Conversations
            </div>
            <span className="text-xs text-ink-subtle">{conversations.length}</span>
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {conversations.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-ink-subtle">
                No saved conversations yet. Ask a question to start.
              </p>
            ) : (
              conversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                return (
                  <div
                    key={conv.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectConversation(conv.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectConversation(conv.id);
                      }
                    }}
                    className={`group flex w-full cursor-pointer items-start justify-between gap-2 rounded-lg px-3 py-2.5 text-left transition ${
                      isActive
                        ? "bg-brand/15 text-ink"
                        : "text-ink-muted hover:bg-surface-overlay hover:text-ink"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{conv.title}</p>
                      <p className="mt-0.5 truncate text-[11px] text-ink-subtle">
                        {conv.projectName ?? "General"} · {formatRelative(conv.updatedAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteConversation(conv.id, e)}
                      aria-label={`Delete conversation ${conv.title}`}
                      className="rounded p-1 text-ink-subtle opacity-0 transition hover:bg-rose-500/15 hover:text-rose-400 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Main chat pane */}
        <section className="panel panel-dark-shadow flex min-h-0 flex-col overflow-hidden lg:col-span-9">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 border-b border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <div>
                  <p className="font-semibold">
                    {errorCode === "CONFIGURATION_ERROR"
                      ? "AI Service Configuration Required"
                      : errorCode === "AI_SERVICE_UNAVAILABLE"
                        ? "AI Service Unavailable"
                        : "Copilot Request Failed"}
                  </p>
                  <p className="mt-0.5 text-rose-200/90">{errorMessage}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setErrorMessage(null);
                  setErrorCode(null);
                }}
                className="rounded px-2 py-1 text-rose-300 hover:bg-rose-500/20"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Message stream */}
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
            {loadingHistory ? (
              <div className="flex h-full items-center justify-center gap-2 text-sm text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin text-brand" />
                Loading conversation history…
              </div>
            ) : messages.length === 0 ? (
              <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/15 text-brand">
                  <Bot className="h-6 w-6" />
                </div>
                <h2 className="font-display text-lg font-semibold text-ink">
                  Ask AutoOps Copilot
                </h2>
                <p className="mt-1 text-sm text-ink-muted">
                  Answers are grounded in your analyzed repository tree, generated Docker/K8s/CI/Terraform files, and recorded deployment history.
                </p>

                <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => submitMessage(q)}
                      disabled={sending}
                      className="rounded-lg border border-line bg-surface-overlay/60 px-3.5 py-2.5 text-left text-xs font-medium text-ink transition hover:border-brand/50 hover:bg-surface-overlay"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === "user";
                return (
                  <div
                    key={msg.id}
                    className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}
                  >
                    {!isUser && (
                      <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-brand">
                        <Bot className="h-4 w-4" />
                      </div>
                    )}

                    <div
                      className={`max-w-[85%] rounded-xl px-4 py-3 ${
                        isUser
                          ? "bg-brand text-brand-foreground"
                          : "border border-line bg-surface-overlay/50 text-ink"
                      }`}
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
                      ) : (
                        <div className="space-y-3">
                          <MarkdownRenderer content={msg.content} />

                          {msg.relevantFiles.length > 0 && (
                            <div className="border-t border-line/70 pt-2.5">
                              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                                <FileCode2 className="h-3.5 w-3.5 text-brand" />
                                Relevant Files
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {msg.relevantFiles.map((file) => (
                                  <span
                                    key={file}
                                    className="rounded border border-line bg-surface px-2 py-0.5 font-mono text-[11px] text-ink"
                                  >
                                    {file}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          {msg.suggestedActions.length > 0 && (
                            <div className="border-t border-line/70 pt-2.5">
                              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                                Suggested Actions
                              </p>
                              <ul className="space-y-1 text-xs text-ink">
                                {msg.suggestedActions.map((action, idx) => (
                                  <li key={idx} className="flex items-start gap-2">
                                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                                    <span>{action}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {msg.warnings.length > 0 && (
                            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                              <p className="mb-1 flex items-center gap-1.5 font-semibold text-amber-300">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Context & Caveats
                              </p>
                              <ul className="list-disc space-y-0.5 pl-4">
                                {msg.warnings.map((w, idx) => (
                                  <li key={idx}>{w}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          <div className="flex items-center justify-between text-[11px] text-ink-subtle">
                            <span>{msg.model ? `Model: ${msg.model}` : "AutoOps Copilot"}</span>
                            <span>{formatRelative(msg.createdAt)}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {isUser && (
                      <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-overlay text-ink-muted">
                        <UserIcon className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {sending && (
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-brand">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="flex items-center gap-2 rounded-xl border border-line bg-surface-overlay/50 px-4 py-2.5 text-xs text-ink-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
                  Analyzing project context and generating response…
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Composer + quick suggested questions */}
          <div className="border-t border-line bg-surface-raised/80 p-3 sm:p-4">
            {messages.length > 0 && (
              <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-1">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={sending}
                    onClick={() => submitMessage(q)}
                    className="shrink-0 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] text-ink-muted transition hover:border-brand/50 hover:text-ink disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitMessage(input);
              }}
              className="flex items-end gap-2"
            >
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={sending}
                placeholder="Ask about your repository architecture, Docker builds, Kubernetes manifests, CI/CD, or risk issues…"
                className="input-field min-h-[2.75rem] flex-1 resize-none"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="btn-primary h-[2.75rem] shrink-0 px-4"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
