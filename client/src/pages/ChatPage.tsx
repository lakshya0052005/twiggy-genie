import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Trash2,
  User as UserIcon,
  Volume2,
  Wrench
} from 'lucide-react';
import { API_BASE_URL, api, getStoredToken } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import type { CartState, ChatMessage, ConversationSummary, ToolTrace } from '../types';

const SUGGESTED_PROMPTS = [
  'Order something spicy under ₹300 that arrives in 30 minutes.',
  'Show me Jain-friendly options in my city.',
  'Bhai koi tasty paneer dish suggest karo 350 ke andar.',
  'View my cart and preview my order.'
];

const ToolTraceCard: React.FC<{ trace: ToolTrace }> = ({ trace }) => {
  const [expanded, setExpanded] = useState(false);

  const statusColor =
    trace.status === 'completed'
      ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800'
      : trace.status === 'error'
        ? 'border-rose-200 bg-rose-50/70 text-rose-800'
        : 'border-amber-200 bg-amber-50/70 text-amber-800';

  return (
    <div className={`rounded-xl border px-3 py-2 text-xs ${statusColor}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {trace.status === 'started' && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />}
          {trace.status === 'completed' && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
          {trace.status === 'error' && <AlertCircle className="h-3.5 w-3.5 shrink-0" />}
          <span className="inline-flex items-center gap-1 font-mono font-bold">
            <Wrench className="h-3 w-3" />
            {trace.toolName}
          </span>
          <span className="truncate opacity-85">{trace.summary}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {trace.durationMs !== undefined && (
            <span className="text-[10px] opacity-70">{trace.durationMs}ms</span>
          )}
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="rounded p-0.5 hover:bg-black/5"
            aria-label="Toggle tool details"
          >
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-2 space-y-1.5 border-t border-black/10 pt-2 font-mono text-[11px]">
          <div>
            <span className="font-bold">Args:</span>{' '}
            <span className="break-all">{JSON.stringify(trace.args)}</span>
          </div>
          {trace.error && (
            <div className="text-rose-700">
              <span className="font-bold">Error:</span> {trace.error}
            </div>
          )}
          {trace.result !== undefined && (
            <pre className="max-h-40 overflow-auto rounded-lg bg-white/80 p-2 text-[10px] text-slate-700">
              {JSON.stringify(trace.result, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};

export const ChatPage: React.FC = () => {
  const { user } = useAuth();
  const { setCartDirect, clearCart } = useCart();
  const [searchParams] = useSearchParams();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveText, setLiveText] = useState('');
  const [liveTraces, setLiveTraces] = useState<ToolTrace[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchConversations = async () => {
    try {
      const res = await api.get<{ conversations: ConversationSummary[] }>(
        '/api/agent/conversations'
      );
      setConversations(res.data.conversations);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void fetchConversations();
    const initialPrompt = searchParams.get('prompt');
    if (initialPrompt) {
      setInput(initialPrompt);
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [searchParams]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveText, liveTraces]);

  const loadConversation = async (id: string) => {
    setErrorBanner(null);
    const res = await api.get<{
      conversation: { conversationId: string; messages: ChatMessage[] };
    }>(`/api/agent/conversations/${id}`);
    setConversationId(res.data.conversation.conversationId);
    setMessages(res.data.conversation.messages);
  };

  const startNewChat = () => {
    abortRef.current?.abort();
    setConversationId(undefined);
    setMessages([]);
    setLiveText('');
    setLiveTraces([]);
    setErrorBanner(null);
  };

  const handleDeleteConversation = async (id: string) => {
    await api.delete(`/api/agent/conversations/${id}`);
    if (conversationId === id) {
      startNewChat();
    }
    void fetchConversations();
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || streaming) return;

    setErrorBanner(null);
    setInput('');
    setStreaming(true);
    setLiveText('');
    setLiveTraces([]);

    const userMsg: ChatMessage = {
      role: 'user',
      content: text,
      timestamp: new Date().toISOString()
    };
    setMessages((prev) => [...prev, userMsg]);

    const controller = new AbortController();
    abortRef.current = controller;

    let assembledText = '';
    const assembledTraces: ToolTrace[] = [];

    try {
      const token = getStoredToken();
      const response = await fetch(`${API_BASE_URL}/api/agent/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token ?? ''}`
        },
        body: JSON.stringify({ message: text, conversationId }),
        signal: controller.signal
      });

      if (!response.ok || !response.body) {
        throw new Error(`Stream connection failed (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventName = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLine += line.slice(5).trim();
            }
          }
          if (!dataLine) continue;

          const payload = JSON.parse(dataLine) as Record<string, unknown>;

          if (eventName === 'session' && typeof payload.conversationId === 'string') {
            setConversationId(payload.conversationId);
          } else if (eventName === 'text_delta' && typeof payload.delta === 'string') {
            assembledText += payload.delta;
            setLiveText(assembledText);
          } else if (eventName === 'tool_call_start') {
            const trace = payload as unknown as ToolTrace;
            assembledTraces.push(trace);
            setLiveTraces([...assembledTraces]);
          } else if (eventName === 'tool_call_completed' || eventName === 'tool_call_error') {
            const trace = payload as unknown as ToolTrace;
            const idx = assembledTraces.findIndex((t) => t.id === trace.id);
            if (idx >= 0) assembledTraces[idx] = trace;
            else assembledTraces.push(trace);
            setLiveTraces([...assembledTraces]);
          } else if (eventName === 'cart_updated' && payload.cart) {
            setCartDirect(payload.cart as CartState);
          } else if (eventName === 'agent_error') {
            setErrorBanner(String(payload.message ?? 'Agent failed to respond.'));
          } else if (eventName === 'done') {
            const replyText = String(payload.reply ?? assembledText);
            const finalTraces = (payload.toolTraces as ToolTrace[] | undefined) ?? assembledTraces;
            if (payload.cart) {
              setCartDirect(payload.cart as CartState);
            }
            setMessages((prev) => [
              ...prev,
              {
                role: 'assistant',
                content: replyText,
                timestamp: new Date().toISOString(),
                toolTraces: finalTraces
              }
            ]);
            setLiveText('');
            setLiveTraces([]);
            if (speakReplies && 'speechSynthesis' in window) {
              const utter = new SpeechSynthesisUtterance(replyText);
              window.speechSynthesis.speak(utter);
            }
            void fetchConversations();
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorBanner((err as Error).message || 'Failed to stream response');
      }
    } finally {
      setStreaming(false);
    }
  };

  const toggleVoiceInput = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setErrorBanner('Voice input is not supported in this browser.');
      return;
    }

    if (voiceListening) {
      setVoiceListening(false);
      return;
    }

    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    rec.lang = 'en-IN';
    rec.interimResults = false;
    setVoiceListening(true);
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setVoiceListening(false);
    rec.onend = () => setVoiceListening(false);
    rec.start();
  };

  return (
    <div className="grid h-[calc(100vh-7rem)] gap-4 lg:grid-cols-12">
      {/* Conversation History Sidebar */}
      <div className="hidden flex-col rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:col-span-3 lg:flex">
        <button
          type="button"
          onClick={startNewChat}
          className="flex items-center justify-center gap-2 rounded-xl bg-brand-orange px-3 py-2.5 text-xs font-bold text-white transition hover:bg-brand-orangeDark"
        >
          <MessageSquarePlus className="h-4 w-4" />
          New Genie Chat
        </button>

        <div className="scrollbar-thin mt-3 flex-1 space-y-1.5 overflow-y-auto">
          {conversations.length === 0 ? (
            <p className="p-3 text-center text-xs text-slate-400">No saved chats yet</p>
          ) : (
            conversations.map((c) => (
              <div
                key={c.conversationId}
                className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition ${
                  conversationId === c.conversationId
                    ? 'bg-brand-orangeLight font-bold text-brand-orangeDark'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void loadConversation(c.conversationId)}
                  className="min-w-0 flex-1 truncate text-left"
                >
                  {c.title}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteConversation(c.conversationId)}
                  className="opacity-0 transition group-hover:opacity-100 hover:text-rose-600"
                  aria-label="Delete conversation"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Main Genie Chat Panel */}
      <div className="flex min-h-0 flex-col rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-9">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-orange text-white">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-brand-charcoal">
                Twiggy Genie AI Assistant
              </h1>
              <p className="text-[11px] text-brand-muted">
                MCP Tool Calling • {user?.diet} • {user?.city}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSpeakReplies((v) => !v)}
              title="Toggle spoken AI replies"
              className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                speakReplies
                  ? 'border-brand-orange bg-brand-orangeLight text-brand-orangeDark'
                  : 'border-slate-200 text-slate-500 hover:bg-slate-50'
              }`}
            >
              <Volume2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void clearCart()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <Trash2 className="h-3.5 w-3.5 text-rose-500" />
              Clear Cart
            </button>
          </div>
        </div>

        {errorBanner && (
          <div className="mx-5 mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorBanner}</span>
          </div>
        )}

        {/* Messages Feed */}
        <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 && !streaming && (
            <div className="mx-auto max-w-xl py-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-orangeLight text-brand-orange">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="mt-3 text-lg font-extrabold text-brand-charcoal">
                What are you craving today, {user?.name?.split(' ')[0]}?
              </h2>
              <p className="mt-1 text-xs text-brand-muted">
                Every request executes verified MCP tools with live dietary &amp; allergen checks.
              </p>
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                {SUGGESTED_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void sendMessage(p)}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left text-xs font-medium text-brand-charcoal transition hover:border-brand-orange hover:bg-orange-50/50"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'assistant' && (
                <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-orangeLight text-brand-orangeDark">
                  <Bot className="h-4 w-4" />
                </div>
              )}

              <div className={`max-w-[82%] space-y-2 ${msg.role === 'user' ? 'items-end' : ''}`}>
                {msg.toolTraces && msg.toolTraces.length > 0 && (
                  <div className="space-y-1.5">
                    {msg.toolTraces.map((trace) => (
                      <ToolTraceCard key={trace.id} trace={trace} />
                    ))}
                  </div>
                )}

                <div
                  className={`whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'rounded-tr-sm bg-brand-charcoal text-white'
                      : 'rounded-tl-sm border border-slate-200 bg-slate-50/70 text-brand-charcoal'
                  }`}
                >
                  {msg.content}
                </div>
              </div>

              {msg.role === 'user' && (
                <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-slate-700">
                  <UserIcon className="h-4 w-4" />
                </div>
              )}
            </div>
          ))}

          {streaming && (
            <div className="flex gap-3">
              <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-orangeLight text-brand-orangeDark">
                <Bot className="h-4 w-4" />
              </div>
              <div className="max-w-[82%] space-y-2">
                {liveTraces.map((trace) => (
                  <ToolTraceCard key={trace.id} trace={trace} />
                ))}
                <div className="whitespace-pre-wrap rounded-2xl rounded-tl-sm border border-orange-200 bg-orange-50/50 px-4 py-3 text-sm text-brand-charcoal">
                  {liveText || (
                    <span className="inline-flex items-center gap-2 text-xs text-brand-muted">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-orange" />
                      Genie is thinking &amp; running MCP tools...
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Chat Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="flex items-center gap-2 border-t border-slate-100 p-4"
        >
          <button
            type="button"
            onClick={toggleVoiceInput}
            title="Voice input"
            className={`rounded-xl border p-2.5 transition ${
              voiceListening
                ? 'border-rose-300 bg-rose-50 text-rose-600'
                : 'border-slate-200 text-slate-500 hover:bg-slate-50'
            }`}
          >
            {voiceListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Genie e.g. 'Order spicy veg under ₹300, no peanuts'..."
            className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:border-brand-orange focus:outline-none"
          />

          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-orange px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-orangeDark disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
};
