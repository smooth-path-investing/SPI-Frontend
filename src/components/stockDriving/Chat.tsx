import { useEffect, useRef, useState } from 'react';
import MessageRenderer, { RasPanel } from './MessageRenderer';
import StockMechanicPanel from './StockMechanicPanel';
import FactorCorrelationPanel from './FactorCorrelationPanel';
import { RUNTIME_CONFIG, buildApiUrl } from '@/lib/runtimeConfig';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

// Example questions, listed in the sidebar under Tools; each sends itself.
const STARTERS = [
  "What is AAPL's Sharpe ratio p.a. versus IVV?",
  'What is the volatility of my portfolio of AAPL, MSFT and XOM?',
  'What are the volatilities of AAPL, MSFT and XOM individually?',
];

const SECTION_LABEL = 'px-2 text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--muted-text)]';

function ChartIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 3v18h18" />
      <path d="M7 15l4-4 3 3 6-7" />
    </svg>
  );
}

function FactorIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="6" cy="17" r="1.5" />
      <circle cx="10" cy="11" r="1.5" />
      <circle cx="15" cy="13" r="1.5" />
      <circle cx="19" cy="6" r="1.5" />
      <path d="M4 20l16-16" opacity="0.5" />
    </svg>
  );
}

function SidebarIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </svg>
  );
}

function TypingIndicator() {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[var(--accent)] text-[10px] font-bold text-black">R</span>
      <div className="flex items-center gap-1">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--muted-text)]"
            style={{ animationDelay: `${i * 0.15}s` }}
          />
        ))}
      </div>
    </div>
  );
}

interface ChatProps {
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
}

export default function Chat({ messages, setMessages }: ChatProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Stock Performance panel embedded inside chat
  const [showStockPanel, setShowStockPanel] = useState(false);
  // Factor Correlation tool, opened from Tools in the same way
  const [showFactorPanel, setShowFactorPanel] = useState(false);
  // RAS full analysis (side column) and the left sidebar
  const [rasPanel, setRasPanel] = useState<string | null>(null);
  const [showSide, setShowSide] = useState(true);

  const openStockPanel = () => {
    setShowStockPanel(true);
  };

  const openRasPanel = (raw: string) => {
    setRasPanel(raw);
    setShowSide(false); // make room for the analysis; the sidebar button brings it back
  };

  const newChat = () => {
    setMessages([]);
    setRasPanel(null);
    setInput('');
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent, loading]);

  const sendMessage = async (text?: string) => {
    const userText = text || input.trim();
    if (!userText || loading) return;

    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: userText }]);
    setLoading(true);
    setStreamingContent('');

    try {
      const res = await fetch(buildApiUrl('/api/chat', RUNTIME_CONFIG.stockAssetsApiBaseUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userText, stream: false }),
      });

      if (res.headers.get('content-type')?.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let full = '';

        // eslint-disable-next-line no-constant-condition
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const text = decoder.decode(value);
          const lines = text.split('\n');
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const data = JSON.parse(line.slice(6));
                if (data.chunk) {
                  full += data.chunk;
                  setStreamingContent(full);
                }
              } catch {
                // ignore malformed SSE chunks
              }
            }
          }
        }

        setStreamingContent('');
        setMessages((prev) => [...prev, { role: 'assistant', content: full }]);
      } else {
        const data = await res.json();
        setMessages((prev) => [...prev, { role: 'assistant', content: data.response }]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Error connecting to backend: ${err instanceof Error ? err.message : String(err)}.`,
        },
      ]);
    } finally {
      setLoading(false);
      setStreamingContent('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
  };

  // Stock Performance panel is showing — swap it in for the whole chat body,
  // but keep it inside the same container so the tab/page around us doesn't change.
  if (showFactorPanel) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <button
            className="rounded-full border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[var(--muted-text)] hover:text-[var(--foreground)]"
            onClick={() => setShowFactorPanel(false)}
          >
            Back to Chat
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <FactorCorrelationPanel />
        </div>
      </div>
    );
  }

  if (showStockPanel) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <button
            className="rounded-full border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[var(--muted-text)] hover:text-[var(--foreground)]"
            onClick={() => setShowStockPanel(false)}
          >
            Back to Chat
          </button>
        </div>
        <div className="flex-1">
          <StockMechanicPanel />
        </div>
      </div>
    );
  }

  const composer = (
    <div className="mx-auto w-full max-w-3xl">
      <div className="flex flex-col gap-2 rounded-3xl border border-white/15 bg-white/[0.04] p-3 focus-within:border-[var(--accent)]/50">
        <label htmlFor="ras-ask" className="sr-only">
          Ask RAS
        </label>
        <textarea
          id="ras-ask"
          ref={textareaRef}
          rows={1}
          placeholder="Ask about a stock, a statistic or your portfolio…"
          value={input}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          disabled={loading}
          className="max-h-[140px] resize-none bg-transparent px-2 pt-1 text-[15px] text-[var(--foreground)] placeholder:text-[var(--muted-text)]/70 focus:outline-none"
        />
        <div className="flex items-center gap-2">
          <button
            type="button"
            title="Open Stock Performance"
            onClick={openStockPanel}
            className="flex h-8 items-center gap-1.5 rounded-full border border-white/15 px-3 text-xs font-medium text-[var(--muted-text)] hover:border-[var(--accent)]/50 hover:text-[var(--accent)]"
          >
            <ChartIcon size={14} /> Stock Performance
          </button>
          <button
            type="button"
            title="Open Factor Correlation"
            onClick={() => setShowFactorPanel(true)}
            className="flex h-8 items-center gap-1.5 rounded-full border border-white/15 px-3 text-xs font-medium text-[var(--muted-text)] hover:border-[var(--accent)]/50 hover:text-[var(--accent)]"
          >
            <FactorIcon size={14} /> Factor Correlation
          </button>
          <button
            type="button"
            onClick={() => void sendMessage()}
            disabled={loading || !input.trim()}
            aria-label="Send"
            className="ml-auto flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent)] text-black transition-all hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
          </button>
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] text-[var(--muted-text)]">
        RAS reports historical statistics and staging rules. It is not investment advice.
      </p>
    </div>
  );

  return (
    <div className="flex h-full">
      {/* Left: new chat, tools, portfolios */}
      {showSide && (
        <nav
          aria-label="Chat menu"
          className="hidden w-56 shrink-0 flex-col gap-6 overflow-y-auto border-r border-white/10 bg-white/[0.02] p-3 md:flex"
        >
          <button
            type="button"
            onClick={newChat}
            className="flex h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3 text-sm font-medium text-[var(--foreground)] hover:border-[var(--accent)]/40"
          >
            <span className="text-lg leading-none">+</span> New chat
          </button>

          <div className="flex flex-col gap-0.5">
            <div className={`${SECTION_LABEL} pb-1`}>Tools</div>
            <button
              type="button"
              onClick={openStockPanel}
              className="flex items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-[var(--accent)] hover:bg-white/[0.05]"
            >
              <ChartIcon /> Stock Performance
            </button>
            <button
              type="button"
              onClick={() => setShowFactorPanel(true)}
              className="flex items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-[var(--accent)] hover:bg-white/[0.05]"
            >
              <FactorIcon /> Factor Correlation
            </button>
            {STARTERS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendMessage(q)}
                disabled={loading}
                className="rounded-lg px-2 py-1.5 text-left text-[13px] leading-snug text-[var(--foreground)]/80 hover:bg-white/[0.05] hover:text-[var(--foreground)] disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-1">
            <div className={SECTION_LABEL}>Chats</div>
            <div className="px-2 text-xs text-[var(--muted-text)]">Your chats will appear here.</div>
          </div>
        </nav>
      )}

      {/* Middle: the conversation */}
      <div className="flex h-full min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
          <button
            type="button"
            onClick={() => setShowSide((v) => !v)}
            aria-label={showSide ? 'Hide menu' : 'Show menu'}
            title={showSide ? 'Hide menu' : 'Show menu'}
            className="hidden rounded-lg p-2 text-[var(--muted-text)] hover:bg-white/10 hover:text-[var(--foreground)] md:block"
          >
            <SidebarIcon />
          </button>
          {!showSide && messages.length > 0 && (
            <button
              type="button"
              onClick={newChat}
              className="rounded-lg px-2 py-1.5 text-xs text-[var(--muted-text)] hover:bg-white/10 hover:text-[var(--foreground)]"
            >
              + New chat
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl space-y-7 px-4 py-6 sm:px-6">
            {messages.length === 0 && !loading && (
              <div className="flex min-h-[60vh] flex-col items-center justify-center gap-7">
                <div className="space-y-1 text-center">
                  <h2 className="text-4xl font-bold tracking-tight text-[var(--accent)] sm:text-5xl">RAS</h2>
                  <p className="text-sm text-[var(--muted-text)]">Regime Adaptive System</p>
                </div>
                <div className="w-full">{composer}</div>
              </div>
            )}

            {messages.map((msg, i) =>
              msg.role === 'user' ? (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-white/[0.07] px-4 py-2.5 text-sm text-[var(--foreground)]">
                    <MessageRenderer content={msg.content} role={msg.role} onSend={sendMessage} />
                  </div>
                </div>
              ) : (
                <div key={i} className="text-sm leading-relaxed text-[var(--foreground)]/90">
                  <MessageRenderer content={msg.content} role={msg.role} onSend={sendMessage} onOpenPanel={openRasPanel} />
                </div>
              ),
            )}

            {streamingContent && (
              <div className="text-sm leading-relaxed text-[var(--foreground)]/90">
                <MessageRenderer content={streamingContent} role="assistant" onSend={sendMessage} />
              </div>
            )}

            {loading && !streamingContent && <TypingIndicator />}

            <div ref={bottomRef} />
          </div>
        </div>

        {messages.length > 0 && <div className="px-3 pb-3 pt-2 sm:px-6">{composer}</div>}
      </div>

      {/* Right: RAS full analysis */}
      {rasPanel && (
        <aside className="fixed inset-0 z-50 overflow-y-auto bg-neutral-950 lg:static lg:z-auto lg:h-full lg:w-[440px] lg:shrink-0 lg:border-l lg:border-white/10 lg:bg-transparent">
          <RasPanel raw={rasPanel} onClose={() => setRasPanel(null)} onSend={(q) => void sendMessage(q)} />
        </aside>
      )}
    </div>
  );
}
