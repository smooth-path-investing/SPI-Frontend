import { useEffect, useRef, useState } from 'react';
import MessageRenderer, { RasPanel } from './MessageRenderer';
import StockMechanicPanel from './StockMechanicPanel';
import { RUNTIME_CONFIG, buildApiUrl } from '@/lib/runtimeConfig';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

// Starting points on an empty chat: each sends its question as written.
const STARTERS = [
  { label: 'One stock, one statistic', query: "What is AAPL's Sharpe ratio p.a. versus IVV?" },
  { label: 'Your portfolio', query: 'What is the volatility of my portfolio of AAPL, MSFT and XOM?' },
  { label: 'Several stocks', query: 'What are the volatilities of AAPL, MSFT and XOM individually?' },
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

          <div className="flex flex-col gap-1">
            <div className={SECTION_LABEL}>Tools</div>
            <button
              type="button"
              onClick={openStockPanel}
              className="flex items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-[var(--accent)] hover:bg-white/[0.05]"
            >
              <ChartIcon /> Stock Performance
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <div className={SECTION_LABEL}>My portfolios</div>
            <div className="rounded-xl border border-dashed border-white/15 px-3 py-2.5 text-xs text-[var(--muted-text)]">
              Load a portfolio or watchlist to track it here. Coming soon.
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className={SECTION_LABEL}>Saved chats</div>
            <div className="px-2 text-xs text-[var(--muted-text)]">Coming soon.</div>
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
              <div className="space-y-6 pt-6">
                <div className="space-y-2">
                  <h2 className="text-2xl font-semibold tracking-tight text-[var(--foreground)] sm:text-3xl">
                    Ask RAS about any stock or portfolio
                  </h2>
                  <p className="max-w-xl text-sm text-[var(--muted-text)]">
                    Every number is computed from quarterly data with the same rules for every stock. The answer shows
                    what it compared against and how a position would be staged.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {STARTERS.map((s) => (
                    <button
                      key={s.query}
                      type="button"
                      onClick={() => void sendMessage(s.query)}
                      className="flex flex-col gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left text-sm text-[var(--foreground)] transition-colors hover:border-[var(--accent)]/40"
                    >
                      <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--accent)]">{s.label}</span>
                      {s.query}
                    </button>
                  ))}
                  <div className="flex flex-col gap-1.5 rounded-xl border border-dashed border-white/15 p-4 text-sm text-[var(--muted-text)]">
                    <span className="text-[11px] font-medium uppercase tracking-[0.08em]">Predictions · coming soon</span>
                    Long, watchlist and short picks from SigGA, inside the chat.
                  </div>
                </div>

                <button
                  type="button"
                  onClick={openStockPanel}
                  className="flex w-full items-center gap-3 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/[0.06] p-4 text-left transition-colors hover:border-[var(--accent)]/60"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-black">
                    <ChartIcon size={20} />
                  </span>
                  <span className="flex flex-col">
                    <span className="text-sm font-semibold text-[var(--accent)]">Stock Performance</span>
                    <span className="text-xs text-[var(--muted-text)]">
                      Open the interactive performance tool for any ticker, without asking a question.
                    </span>
                  </span>
                  <span className="ml-auto text-[var(--accent)]">→</span>
                </button>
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

        {/* Composer */}
        <div className="px-3 pb-3 pt-2 sm:px-6">
          <div className="mx-auto w-full max-w-3xl">
            <div className="flex flex-col gap-2 rounded-2xl border border-white/15 bg-white/[0.04] p-3 focus-within:border-[var(--accent)]/50">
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
                className="max-h-[140px] resize-none bg-transparent px-1 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-text)]/70 focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  title="Open Stock Performance"
                  onClick={openStockPanel}
                  className="flex h-8 items-center gap-1.5 rounded-full border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-3 text-xs font-medium text-[var(--accent)] hover:border-[var(--accent)]"
                >
                  <ChartIcon size={14} /> Stock Performance
                </button>
                <button
                  type="button"
                  onClick={() => void sendMessage()}
                  disabled={loading || !input.trim()}
                  aria-label="Send"
                  className="ml-auto flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-black transition-all hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-40"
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
        </div>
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
