import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, MessageSquare, Search, Send } from "lucide-react";
import { useAuth } from "@/app/authContext";
import { useDemoSession } from "@/app/demoSessionContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/state-views";
import type {
  MessageTemplateRecord,
  WhatsAppConversationRecord,
  WhatsAppMessageRecord,
} from "@/features/automations/types";
import type { MembersRepositoryContext } from "@/features/members/membersRepository";
import { cn } from "@/lib/utils";
import { fetchInboxWorkspace, sendWhatsAppReply } from "./inboxRepository";

export function InboxPage() {
  const { isAuthenticated, activeGym } = useAuth();
  const { tenant } = useDemoSession();

  const repoCtx: MembersRepositoryContext = useMemo(
    () => ({
      isLive: isAuthenticated,
      gymId: isAuthenticated ? (activeGym?.id ?? "") : tenant.id,
    }),
    [isAuthenticated, activeGym?.id, tenant.id]
  );

  const [conversations, setConversations] = useState<WhatsAppConversationRecord[]>([]);
  const [messages, setMessages] = useState<WhatsAppMessageRecord[]>([]);
  const [templates, setTemplates] = useState<MessageTemplateRecord[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string>("");
  const [search, setSearch] = useState("");
  const [replyText, setReplyText] = useState("");
  const [selectedTemplateKey, setSelectedTemplateKey] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!repoCtx.gymId) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchInboxWorkspace(repoCtx);
    setLoading(false);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    setConversations(res.conversations);
    setMessages(res.messages);
    setTemplates(res.templates);
    setNowMs(Date.now());
    setSelectedConvId((prev) => prev || res.conversations[0]?.id || "");
  }, [repoCtx]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadData();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loadData]);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        (c.display_name ?? "").toLowerCase().includes(q) ||
        c.phone_e164.toLowerCase().includes(q)
    );
  }, [conversations, search]);

  const activeConv =
    conversations.find((c) => c.id === selectedConvId) ??
    filteredConversations[0];

  const activeMessages = useMemo(
    () =>
      activeConv
        ? messages.filter((m) => m.conversation_id === activeConv.id)
        : [],
    [messages, activeConv]
  );

  const isWindowOpen = Boolean(
    activeConv?.customer_window_expires_at &&
      new Date(activeConv.customer_window_expires_at).getTime() > nowMs
  );

  const approvedTemplates = templates.filter(
    (t) => t.approval_status === "approved"
  );

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeConv) return;
    setSendError(null);

    if (isWindowOpen) {
      if (!replyText.trim()) return;
      const res = await sendWhatsAppReply(repoCtx, {
        conversationId: activeConv.id,
        bodyText: replyText.trim(),
        messageType: "text",
      });
      if (res.error) {
        setSendError(res.error);
        return;
      }
      setReplyText("");
      void loadData();
    } else {
      const tpl =
        approvedTemplates.find((t) => t.template_key === selectedTemplateKey) ??
        approvedTemplates[0];
      if (!tpl) {
        setSendError("No approved template available.");
        return;
      }
      const res = await sendWhatsAppReply(repoCtx, {
        conversationId: activeConv.id,
        bodyText: tpl.body_text,
        messageType: "template",
        templateName: tpl.meta_template_name ?? tpl.template_key,
      });
      if (res.error) {
        setSendError(res.error);
        return;
      }
      void loadData();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            WhatsApp Inbox
          </h1>
          <p className="text-xs text-ink-muted">
            {isAuthenticated
              ? "Official WhatsApp Business Cloud API"
              : "Simulated demo conversations"}
          </p>
        </div>
      </div>

      {loading ? (
        <Skeleton className="h-72 w-full" />
      ) : errorMsg ? (
        <ErrorState
          title="Unable to load inbox"
          description={errorMsg}
          actionLabel="Retry"
          onAction={() => void loadData()}
        />
      ) : conversations.length === 0 ? (
        <EmptyState
          title="No conversations yet"
          description="Inbound member WhatsApp replies will appear here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Conversation List */}
          <div className="space-y-2.5 lg:col-span-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or phone..."
                className="w-full rounded-lg border border-hairline bg-surface pl-9 pr-3 py-2 text-sm text-ink"
              />
            </div>

            <ul className="divide-y divide-hairline overflow-hidden rounded-xl bg-surface">
              {filteredConversations.map((c) => {
                const selected = c.id === activeConv?.id;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedConvId(c.id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left transition-colors cursor-pointer",
                        selected ? "bg-surface-elevated" : "hover:bg-surface-elevated/50"
                      )}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">
                          {c.display_name ?? c.phone_e164}
                        </p>
                        <p className="truncate text-xs text-ink-muted tabular-nums">
                          {c.phone_e164}
                        </p>
                      </div>
                      {c.unread_count > 0 && (
                        <Badge variant="volt">{c.unread_count}</Badge>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Active Conversation Thread */}
          <div className="flex flex-col justify-between rounded-xl bg-surface p-4 lg:col-span-8 min-h-[420px]">
            {activeConv ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
                  <div>
                    <p className="font-display text-base font-semibold text-ink">
                      {activeConv.display_name ?? activeConv.phone_e164}
                    </p>
                    <p className="text-xs text-ink-muted tabular-nums">
                      {activeConv.phone_e164} ·{" "}
                      {isWindowOpen
                        ? "24h reply window open"
                        : "Outside 24h window (approved template required)"}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {activeConv.member_id && (
                      <Link
                        to="/members"
                        className="text-xs font-medium text-accent-text hover:underline"
                      >
                        View member
                      </Link>
                    )}
                    <a
                      href={`https://wa.me/${activeConv.phone_e164.replace("+", "")}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-surface-elevated px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted"
                    >
                      <span>Open in WhatsApp</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                {/* Message Bubbles */}
                <div className="my-4 flex-1 space-y-2.5 overflow-y-auto max-h-[300px]">
                  {activeMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={cn(
                        "max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs",
                        msg.direction === "outbound"
                          ? "ml-auto bg-accent/18 text-ink"
                          : "bg-surface-elevated text-ink"
                      )}
                    >
                      <p className="leading-relaxed">{msg.body_text}</p>
                      <p className="mt-1 text-[10px] text-ink-muted">
                        {msg.status}
                        {msg.is_simulated ? " · Simulated" : ""}
                      </p>
                    </div>
                  ))}
                </div>

                {sendError && (
                  <p className="mb-2 text-xs text-status-error">{sendError}</p>
                )}

                {/* Composer */}
                <form onSubmit={handleSend} className="flex gap-2 border-t border-hairline pt-3">
                  {isWindowOpen ? (
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Type a reply..."
                      className="flex-1 rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-sm text-ink"
                    />
                  ) : (
                    <select
                      value={selectedTemplateKey}
                      onChange={(e) => setSelectedTemplateKey(e.target.value)}
                      className="flex-1 rounded-lg border border-hairline bg-surface-elevated px-3 py-2 text-xs text-ink"
                    >
                      {approvedTemplates.length === 0 ? (
                        <option value="">No approved templates</option>
                      ) : (
                        approvedTemplates.map((t) => (
                          <option key={t.id} value={t.template_key}>
                            Template: {t.name}
                          </option>
                        ))
                      )}
                    </select>
                  )}

                  <Button type="submit" size="sm">
                    <Send className="h-3.5 w-3.5" />
                    Send
                  </Button>
                </form>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-xs text-ink-muted">
                <MessageSquare className="mr-2 h-4 w-4" />
                Select a conversation
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
