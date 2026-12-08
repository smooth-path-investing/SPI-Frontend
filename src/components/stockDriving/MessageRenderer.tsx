import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { RUNTIME_CONFIG, buildApiUrl } from '@/lib/runtimeConfig';

const SECTION_RE = /<!--SECTION:(summary|stability|trading)-->\s*/;
const SUGGEST_RE = /<!--TICKER_SUGGEST:([A-Z]{1,5}):([A-Z]{1,5})-->/;
const DOWNLOAD_OFFER = 'Would you like this analysis as a downloadable';

interface LivetradingSectionsData {
  summary?: string;
  details?: string;
}

function parseLivetradingSections(content: string): LivetradingSectionsData | null {
  if (!content.includes('<!--SECTION:summary-->')) return null;
  const parts = content.split(SECTION_RE);
  const sections: LivetradingSectionsData = {};
  for (let i = 1; i < parts.length - 1; i += 2) {
    sections[parts[i] as keyof LivetradingSectionsData] = parts[i + 1].trim();
  }
  return sections.summary ? sections : null;
}

function parseSuggestion(content: string) {
  const m = SUGGEST_RE.exec(content);
  return m ? { suggested: m[1], original: m[2] } : null;
}

const chipClass =
  'rounded-full border border-[var(--accent)]/35 bg-[var(--accent)]/10 px-3 py-1.5 text-xs font-medium text-[var(--accent)] transition-colors hover:bg-[var(--accent)]/20';

function TickerSuggestion({
  suggested,
  original,
  onAccept,
}: {
  suggested: string;
  original: string;
  onAccept: (text: string) => void;
}) {
  return (
    <div className="text-sm text-[var(--foreground)]/85">
      Did you mean <strong>{suggested}</strong> instead of <em>{original}</em>?
      <div className="mt-2">
        <button className={chipClass} onClick={() => onAccept(suggested)}>
          Yes, search {suggested}
        </button>
      </div>
    </div>
  );
}

function HtmlArtifact({ html }: { html: string }) {
  const [expanded, setExpanded] = useState(false);
  const height = expanded ? '85vh' : '520px';

  const isFactor = html.includes('factorfree') || html.includes('FACTOR_CORRELATION');
  const tickerMatch = html.match(/(?:INIT_TICKER|INITIAL_TICKER)\s*=\s*"([A-Z]{1,5})"/);
  const ticker = tickerMatch ? tickerMatch[1] : null;

  const src =
    isFactor && ticker
      ? buildApiUrl(`/api/factorapp/${ticker}`, RUNTIME_CONFIG.stockAssetsApiBaseUrl)
      : null;

  return (
    <div>
      <div className="mb-1.5 flex justify-end">
        <button className={chipClass} onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Collapse' : 'Expand'}
        </button>
      </div>
      {src ? (
        <iframe
          src={src}
          style={{ height }}
          className="block w-full rounded-lg border-0 bg-black transition-[height] duration-200"
          title="Factor App"
        />
      ) : (
        <iframe
          srcDoc={html}
          style={{ height }}
          className="block w-full rounded-lg border-0 bg-black transition-[height] duration-200"
          sandbox="allow-scripts allow-forms allow-popups"
          title="App"
        />
      )}
    </div>
  );
}

function DownloadButtons({ content }: { content: string }) {
  const body = content.split(DOWNLOAD_OFFER)[0].trim();

  const download = async (fmt: string) => {
    try {
      const res = await fetch(buildApiUrl(`/api/export?fmt=${fmt}`, RUNTIME_CONFIG.stockAssetsApiBaseUrl));
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `analysis.${fmt}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <div>
      <ReactMarkdown>{body}</ReactMarkdown>
      <div className="mt-3 flex gap-2">
        <button className={chipClass} onClick={() => download('docx')}>
          Download Word
        </button>
        <button className={chipClass} onClick={() => download('pdf')}>
          Download PDF
        </button>
      </div>
    </div>
  );
}

function LivetradingSections({ sections }: { sections: LivetradingSectionsData }) {
  const [showDetails, setShowDetails] = useState(false);
  return (
    <div>
      <ReactMarkdown>{sections.summary ?? ''}</ReactMarkdown>
      <button className={`${chipClass} mt-2`} onClick={() => setShowDetails((v) => !v)}>
        {showDetails ? 'Hide' : 'Show'} Volatility Risk Profile & Trading Implications
      </button>
      {showDetails && sections.details && (
        <div className="mt-2">
          <ReactMarkdown>{sections.details}</ReactMarkdown>
        </div>
      )}
    </div>
  );
}

interface MessageRendererProps {
  content: string;
  onOpenPanel?: (raw: string) => void;
  role: 'user' | 'assistant';
  onSend: (text: string) => void;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
// ── RAS answer (ras-answer/1.0 and 1.1) ────────────────────────────────────
// The backend ends its answer with a hidden <!--RAS_ANSWER:{json}--> block.
// The chat shows a short summary; the full analysis opens in the side panel.
// Every number shown here comes from the payload's *_text fields (no math here).

export function readRasPayload(raw: string): any | null {
  const m = raw.match(/<!--RAS_ANSWER:([\s\S]*?)-->\s*$/);
  if (!m) return null;
  try {
    const p = JSON.parse(m[1]);
    return (p.concepts || []).some((c: any) => c?.comparison?.rows?.length) ? p : null;
  } catch {
    return null;
  }
}

const fullConcepts = (p: any): any[] => (p?.concepts || []).filter((c: any) => c?.comparison?.rows?.length);

const OUTCOME_CHIP: Record<string, string> = {
  better: 'bg-emerald-400/15 text-emerald-300',
  close: 'bg-[var(--accent)]/15 text-[var(--accent)]',
  worse: 'bg-rose-400/15 text-rose-300',
};
const SPEED_CHIP: Record<string, string> = {
  FAST: 'bg-rose-400/15 text-rose-300',
  MEDIUM: 'bg-[var(--accent)]/15 text-[var(--accent)]',
  SLOW: 'bg-sky-400/15 text-sky-300',
  MONITOR: 'bg-white/10 text-[var(--muted-text)]',
};
const NEUTRAL_CHIP = 'bg-white/10 text-[var(--muted-text)]';

// Display formatting only (thousands separators, % signs); no numbers are computed here.
const isNum = (v: any): v is number => typeof v === 'number' && Number.isFinite(v);
const money = (v: any) => (isNum(v) ? Math.round(v).toLocaleString('en-US') : '—');
const signedMoney = (v: any) => (isNum(v) ? `${v >= 0 ? '+' : '−'}${Math.round(Math.abs(v)).toLocaleString('en-US')}` : '—');
const pct = (v: any, signed = false) => (isNum(v) ? `${signed && v >= 0 ? '+' : ''}${(v * 100).toFixed(2)}%` : '—');
const price = (v: any) => (isNum(v) ? v.toFixed(2) : '—');

// "hold — momentum continuation override" -> chip "HOLD", note "Momentum continuation override"
function stanceParts(stance: string): { chip: string; note: string; tone: string } {
  const [head, ...rest] = String(stance || '').split(' — ');
  const h = head.trim().toLowerCase();
  const tone = h.startsWith('sell')
    ? 'bg-rose-400/15 text-rose-300'
    : h.startsWith('buy')
      ? 'bg-emerald-400/15 text-emerald-300'
      : 'bg-[var(--accent)]/15 text-[var(--accent)]';
  const note = rest.join(' — ').trim();
  return { chip: head.trim().toUpperCase(), note: note ? note[0].toUpperCase() + note.slice(1) : '', tone };
}

function portfolioName(p: any): string | null {
  const base = p?.portfolio_table?.portfolio?.base;
  return Array.isArray(base) && base.length ? base.join(', ') : null;
}

function Chip({ text, tone }: { text: string; tone?: string }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${tone || NEUTRAL_CHIP}`}>
      {text}
    </span>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted-text)]">{title}</h4>
      {children}
    </section>
  );
}

function bandRow(c: any): any | null {
  return (c.comparison.rows || []).find((r: any) => r.reference === 'a' && r.band) || null;
}

function refValueText(r: any): string {
  if (!r.available) return 'n/a';
  // Same wording as the text answer: "• vs IVV: 15.06% — unfavorable" -> "15.06%"
  const t = String(r.comparison_text || '').replace(/^•\s*/, '');
  const lead = `vs ${r.reference_label}: `;
  if (t.startsWith(lead)) {
    const body = t.slice(lead.length);
    const cut = body.lastIndexOf(' — ');
    return cut > 0 ? body.slice(0, cut) : body;
  }
  if (r.reference === 'a' && r.band) return `${r.band} (${r.reference_value_text})`;
  if (r.reference === 'b2') return `latest ${r.stock_value_text} vs median ${r.reference_value_text}`;
  return r.reference_value_text ?? '';
}

function shortRef(r: any): string {
  return r.reference_ticker || r.summary_label || r.reference_label || r.reference;
}

// Two bars on one scale: the stock and the reference (rows with two numbers only).
function Bars({ r }: { r: any }) {
  const a = r.stock_value;
  const b = r.reference_value;
  if (!r.available || !isNum(a) || !isNum(b)) return null;
  const max = Math.max(Math.abs(a), Math.abs(b)) || 1;
  const w = (v: number) => `${Math.max(2, (Math.abs(v) / max) * 100)}%`;
  return (
    <div className="mt-2 space-y-1">
      <div className="h-1.5 rounded-full bg-[var(--accent)]" style={{ width: w(a) }} />
      <div className="h-1.5 rounded-full bg-white/30" style={{ width: w(b) }} />
    </div>
  );
}

// Short answer shown inside the chat bubble.
export function RasChat({ payload, text, raw, onSend, onOpenPanel }: {
  payload: any;
  text: string;
  raw: string;
  onSend?: (q: string) => void;
  onOpenPanel?: (raw: string) => void;
}) {
  const concepts = fullConcepts(payload);
  const suggestions = concepts.flatMap((c) => c.suggestions || []).slice(0, 3);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs text-[var(--muted-text)]">
        <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[var(--accent)] text-[10px] font-bold text-black">R</span>
        RAS · computed from your data, not generated
      </div>
      {concepts.map((c, i) => {
        const band = bandRow(c);
        const st = c.trading?.stance ? stanceParts(c.trading.stance) : null;
        return (
          <div key={i} className="space-y-2">
            {portfolioName(payload) && (
              <div className="text-xs text-[var(--muted-text)]">Portfolio {portfolioName(payload)}</div>
            )}
            <p className="text-[15px]">
              <span className="text-[var(--muted-text)]">{c.label}</span>{' '}
              <strong className="text-xl tabular-nums text-[var(--accent)]">{c.comparison.stock_value_text}</strong>
              {band && band.stock_value_text && band.stock_value_text !== c.comparison.stock_value_text && (
                <span className="tabular-nums"> ({band.stock_value_text})</span>
              )}
              {band && (
                <span>
                  {' '}
                  · {band.band} band ({band.bands?.ranges?.[band.band] ?? band.reference_value_text})
                </span>
              )}
            </p>
            {c.comparison.interpretation ? (
              <p className="text-[var(--foreground)]/80">{c.comparison.interpretation}</p>
            ) : (
              c.comparison.summary_text && <p className="text-[var(--foreground)]/80">{c.comparison.summary_text}</p>
            )}
            {st && (
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${st.tone}`}>{st.chip}</span>
                {st.note && <span className="text-sm text-[var(--foreground)]/80">{st.note}</span>}
              </div>
            )}
          </div>
        );
      })}

      {onOpenPanel && (
        <button
          type="button"
          onClick={() => onOpenPanel(raw)}
          className="text-sm font-semibold text-[var(--accent)] hover:underline"
        >
          Open full analysis →
        </button>
      )}

      {suggestions.length > 0 && onSend && (
        <details className="text-xs text-[var(--muted-text)]">
          <summary className="cursor-pointer select-none">Follow-up questions</summary>
          <ul className="mt-2 space-y-1.5 pl-1">
            {suggestions.map((s: any, i: number) => (
              <li key={i}>
                <button type="button" onClick={() => onSend(s.query)} className="text-left hover:text-[var(--accent)]">
                  {s.query}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <details className="text-xs text-[var(--muted-text)]">
        <summary className="cursor-pointer select-none">Original text answer</summary>
        <div className="mt-2 text-[var(--foreground)]/80">
          <ReactMarkdown>{text}</ReactMarkdown>
        </div>
      </details>
    </div>
  );
}

const VS_IVV_LABELS: Record<string, string> = {
  portf_user_weight: 'Your weights',
  portf_equal_weight: 'Equal weights',
  portf_ivv_weight: 'IVV weights',
};

// Portfolio answers (livetrading_portf, ras-answer 1.2): header panel and broker table.
function PortfolioTable({ t }: { t: any }) {
  const h = t.header || {};
  const rows: any[] = t.rows || [];
  const cell = 'whitespace-nowrap px-2 py-1.5 text-right tabular-nums';
  const head = 'whitespace-nowrap px-2 py-1.5 text-right font-medium text-[var(--muted-text)]';
  return (
    <>
      <Card title={`Portfolio · ${h.pnl_label || ''}${h.as_of ? ` to ${h.as_of}` : ''}`}>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
          <div className="text-[var(--muted-text)]">P&amp;L</div>
          <div className="text-right tabular-nums">{signedMoney(h.pnl)}</div>
          <div className="text-[var(--muted-text)]">Since prior close</div>
          <div className="text-right tabular-nums">{pct(h.since_prior_close, true)}</div>
          <div className="text-[var(--muted-text)]">Unrealized</div>
          <div className="text-right tabular-nums">{signedMoney(h.unrealized)}</div>
          <div className="text-[var(--muted-text)]">Realized</div>
          <div className="text-right tabular-nums">{isNum(h.realized) ? signedMoney(h.realized) : '— (no ledger yet)'}</div>
          <div className="text-[var(--muted-text)]">Net liquidity</div>
          <div className="text-right tabular-nums">{money(h.net_liquidity)}</div>
          <div className="text-[var(--muted-text)]">Gross exposure</div>
          <div className="text-right tabular-nums">{money(h.gross_exposure)}</div>
          <div className="text-[var(--muted-text)]">Cash</div>
          <div className="text-right tabular-nums">
            {money(h.cash)} ({pct(h.cash_pct)})
          </div>
          <div className="text-[var(--muted-text)]">Leverage</div>
          <div className="text-right tabular-nums">{isNum(h.leverage) ? `${h.leverage.toFixed(2)}x` : '—'}</div>
        </div>
        {t.vs_ivv && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {Object.entries(t.vs_ivv).map(([k, v]: [string, any]) => (
              <div key={k} className="rounded-lg border border-white/10 p-2 text-[11px]">
                <div className="text-[var(--muted-text)]">{VS_IVV_LABELS[k] || k} vs IVV</div>
                {v?.available ? (
                  <>
                    <div>Excess {pct(v.excess, true)} p.a.</div>
                    <div>TE {pct(v.te)} p.a.</div>
                  </>
                ) : (
                  <div className="text-[var(--muted-text)]">n/a</div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {rows.length > 0 && (
        <Card title="Holdings">
          <div className="-mx-2 overflow-x-auto">
            <table className="min-w-full text-[11px]">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="px-2 py-1.5 text-left font-medium text-[var(--muted-text)]">Ticker</th>
                  <th className={head}>Shares</th>
                  <th className={head}>Mkt value</th>
                  <th className={head}>Price</th>
                  <th className={head}>Chg %</th>
                  <th className={head}>NetLiq %</th>
                  <th className={head}>P&amp;L</th>
                  <th className={head}>Cum ret</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, j) => (
                  <tr key={j} className="border-b border-white/5">
                    <td className="whitespace-nowrap px-2 py-1.5 font-medium">{r.ticker}</td>
                    <td className={cell}>{money(r.shares)}</td>
                    <td className={cell}>{money(r.mkt_value)}</td>
                    <td className={cell}>{price(r.price_last)}</td>
                    <td className={cell}>{pct(r.chg_pct, true)}</td>
                    <td className={cell}>{pct(r.netliq_pct)}</td>
                    <td className={cell}>{signedMoney(r.pnl)}</td>
                    <td className={cell}>{pct(r.cum_ret, true)}</td>
                  </tr>
                ))}
                {isNum(h.cash) && (
                  <tr>
                    <td className="whitespace-nowrap px-2 py-1.5 font-medium">USD cash</td>
                    <td className={cell} />
                    <td className={cell}>{money(h.cash)}</td>
                    <td className={cell} />
                    <td className={cell} />
                    <td className={cell}>{pct(h.cash_pct)}</td>
                    <td className={cell} />
                    <td className={cell} />
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <details className="mt-3">
            <summary className="cursor-pointer text-xs font-semibold text-[var(--accent)]">RAS view</summary>
            <div className="-mx-2 mt-2 overflow-x-auto">
              <table className="min-w-full text-[11px]">
                <thead>
                  <tr className="border-b border-white/10">
                    <th className="px-2 py-1.5 text-left font-medium text-[var(--muted-text)]">Ticker</th>
                    <th className="px-2 py-1.5 text-left font-medium text-[var(--muted-text)]">Role</th>
                    <th className={head}>Ref. weight</th>
                    <th className={head}>Weight gap</th>
                    <th className={head}>Var. share</th>
                    <th className={head}>Eff. exposure</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, j) => (
                    <tr key={j} className="border-b border-white/5">
                      <td className="whitespace-nowrap px-2 py-1.5 font-medium">{r.ticker}</td>
                      <td className="px-2 py-1.5">{String(r.role || '').replace('portf_', '')}</td>
                      <td className={cell}>{pct(r.reference_weight)}</td>
                      <td className={cell}>{pct(r.weight_gap, true)}</td>
                      <td className={cell}>{pct(r.variance_share)}</td>
                      <td className={cell}>{money(r.effective_exposure)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          {t.reference?.weights && (
            <p className="mt-3 text-[11px] text-[var(--muted-text)]">
              Starting weights, {t.reference.name}:{' '}
              {Object.entries(t.reference.weights)
                .map(([k, v]) => `${k} ${pct(v)}`)
                .join(', ')}
            </p>
          )}
          {t.reweight?.weights && (
            <p className="mt-1 text-[11px] text-[var(--muted-text)]">
              {t.reweight.name}:{' '}
              {Object.entries(t.reweight.weights)
                .map(([k, v]) => `${k} ${pct(v)}`)
                .join(', ')}
            </p>
          )}
        </Card>
      )}
    </>
  );
}

// Full analysis, shown in the side column of the chat.
export function RasPanel({ raw, onClose, onSend }: { raw: string; onClose: () => void; onSend?: (q: string) => void }) {
  const payload = readRasPayload(raw);
  if (!payload) return null;
  const concepts = fullConcepts(payload);
  const ai = payload.unrestricted_ai;
  const aiText = typeof ai === 'string' ? ai : ai?.text || ai?.answer || '';

  return (
    <div className="min-w-0 space-y-4 overflow-x-hidden p-4 text-sm text-[var(--foreground)]/90">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-[var(--foreground)]">Full analysis</h3>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full border border-white/15 px-3 py-1 text-xs text-[var(--muted-text)] hover:text-[var(--foreground)]"
        >
          Close
        </button>
      </div>

      {payload.portfolio_table && <PortfolioTable t={payload.portfolio_table} />}

      {concepts.map((c, i) => {
        const cmp = c.comparison;
        const band = bandRow(c);
        const tr = c.trading || {};
        const rows = c.portfolio?.rows || [];
        return (
          <div key={i} className="space-y-4">
            <div>
              <div className="text-xs text-[var(--muted-text)]">
                {portfolioName(payload) ? `Portfolio · ${portfolioName(payload)}` : [payload.ticker, payload.company_name].filter(Boolean).join(' · ')}
              </div>
              <div className="text-lg font-semibold text-[var(--foreground)]">{c.label}</div>
              {c.subtitle && <div className="text-xs text-[var(--muted-text)]">{c.subtitle}</div>}
            </div>

            <Card title="Summary">
              <div className="text-3xl font-semibold text-[var(--accent)]">{cmp.stock_value_text}</div>
              {band?.bands?.names && (
                <>
                  <div className="mt-3 grid grid-cols-5 gap-1" aria-hidden="true">
                    {band.bands.names.map((n: string) => (
                      <div key={n} className={`h-2 rounded-full ${n === band.band ? 'bg-[var(--accent)]' : 'bg-white/10'}`} />
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-[var(--muted-text)]">
                    {band.bands.names.map((n: string, k: number) => (
                      <span key={n}>
                        {k > 0 && ' · '}
                        {n === band.band ? (
                          <strong className="text-[var(--accent)]">
                            {n} ({band.bands.ranges?.[n]})
                          </strong>
                        ) : (
                          n
                        )}
                      </span>
                    ))}
                  </p>
                </>
              )}
              {cmp.ivv_text && <p className="mt-3 text-xs text-[var(--muted-text)]">{cmp.ivv_text}</p>}
            </Card>

            {tr.stance && (
              <Card title="Trading">
                <div className="mb-2">
                  <Chip text={tr.stance} tone={OUTCOME_CHIP.close} />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="text-[var(--muted-text)]">Standalone</div>
                  <div>{tr.standalone_action}</div>
                  <div className="text-[var(--muted-text)]">vs Index</div>
                  <div>{tr.vs_index_action}</div>
                  <div className="text-[var(--muted-text)]">{portfolioName(payload) ? 'Portfolio' : payload.ticker} return</div>
                  <div>{tr.stock_return_text}</div>
                  <div className="text-[var(--muted-text)]">IVV return</div>
                  <div>{tr.ivv_return_text}</div>
                  <div className="text-[var(--muted-text)]">Relative</div>
                  <div>{tr.relative_pp_text}</div>
                </div>
                {tr.exception_reason && <p className="mt-2 text-[11px]">{tr.exception_reason}</p>}
                {tr.start && (
                  <p className="mt-2 text-[11px] text-[var(--muted-text)]">
                    {tr.start} → {tr.end}
                  </p>
                )}
              </Card>
            )}

            <Card title="Comparison">
              <div className="space-y-3">
                {cmp.rows.map((r: any, j: number) => (
                  <div key={j}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-medium">vs {r.reference_label}</div>
                        <div className="text-[11px] text-[var(--muted-text)]">
                          {refValueText(r)}
                        </div>
                      </div>
                      {r.available ? (
                        <Chip text={r.display_word || r.outcome} tone={OUTCOME_CHIP[r.outcome]} />
                      ) : (
                        <Chip text="n/a" />
                      )}
                    </div>
                    <Bars r={r} />
                  </div>
                ))}
              </div>
              {cmp.summary_text && <p className="mt-3 text-[11px] text-[var(--muted-text)]">{cmp.summary_text}</p>}
            </Card>

            {(cmp.key_figures || []).length > 0 && (
              <Card title="Key figures">
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {cmp.key_figures.map((k: any, j: number) => (
                    <div key={j}>
                      <div className="text-[var(--muted-text)]">{k.label}</div>
                      <div className="font-semibold">{k.value_text}</div>
                      {k.sub_text && <div className="text-[11px] text-[var(--muted-text)]">{k.sub_text}</div>}
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {rows.length > 0 && (
              <Card title={`Staging · ${c.portfolio.stance || ''}`}>
                <div className="grid grid-cols-1 gap-2">
                  {rows.map((r: any, j: number) => (
                    <div key={j} className="rounded-lg border border-white/10 p-3">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium">vs {shortRef(r)}</span>
                        {r.available !== false && r.speed && <Chip text={r.speed} tone={SPEED_CHIP[r.speed]} />}
                      </div>
                      {r.available !== false ? (
                        <>
                          <div className="text-[11px] text-[var(--muted-text)]">
                            {r.steps
                              ? `${r.steps} ${r.steps === 1 ? 'step' : 'steps'}: ${(r.shares || []).join(' + ')} shares`
                              : 'No trade (monitor)'}
                          </div>
                          {r.weight_text && <div className="text-[11px] text-[var(--muted-text)]">Weight: {r.weight_text}</div>}
                          <p className="mt-1 text-[11px]">{r.reason}</p>
                        </>
                      ) : (
                        <p className="text-[11px] text-[var(--muted-text)]">n/a</p>
                      )}
                    </div>
                  ))}
                </div>
                {(c.portfolio.look_through || []).length > 0 && (
                  <div className="mt-3 text-[11px]">
                    <div className="mb-1 text-[var(--muted-text)]">Look-through, each holding:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {c.portfolio.look_through.map((h: any, j: number) => (
                        <span key={j} className="rounded-full border border-white/10 px-2 py-0.5">
                          {h.ticker} · {h.stance}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            )}

            {c.story?.text && (
              <details className="rounded-xl border border-white/10 p-4">
                <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-[var(--muted-text)]">
                  {(c.story.names || []).join(' · ') || 'Story'}
                </summary>
                <p className="mt-2 text-xs">{c.story.text}</p>
              </details>
            )}

            {(c.settings?.text || c.evidence?.text) && (
              <details className="rounded-xl border border-white/10 p-4">
                <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-[var(--muted-text)]">
                  Settings and evidence
                </summary>
                <div className="mt-2 space-y-1 whitespace-pre-line text-xs">
                  {c.settings?.text && <p>{c.settings.text}</p>}
                  {c.evidence?.text && <p>{c.evidence.text}</p>}
                </div>
              </details>
            )}

          </div>
        );
      })}

      {aiText && (
        <details className="rounded-xl border border-white/10 p-4">
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-[var(--muted-text)]">
            Unrestricted AI answer
          </summary>
          <div className="mt-2 text-xs">
            <ReactMarkdown>{aiText}</ReactMarkdown>
          </div>
        </details>
      )}

      {/* Reserved for later: "since last time" changes and the adviser-note export. */}
      <div className="rounded-xl border border-dashed border-white/15 p-4 text-xs text-[var(--muted-text)]">
        <div className="font-semibold">Since last time</div>
        <p className="mt-1">Coming soon.</p>
      </div>
      <button
        type="button"
        disabled
        className="w-full rounded-full border border-white/15 px-3 py-2 text-xs text-[var(--muted-text)] opacity-50"
      >
        Export adviser note (coming soon)
      </button>
    </div>
  );
}

export default function MessageRenderer({ content: rawContent, role, onSend, onOpenPanel }: MessageRendererProps) {
  const content = rawContent.replace(/<!--RAS_ANSWER:[\s\S]*$/, '').trimEnd();
  if (role === 'assistant') {
    const ras = readRasPayload(rawContent);
    if (ras) return <RasChat payload={ras} text={content} raw={rawContent} onSend={onSend} onOpenPanel={onOpenPanel} />;
  }
  if (role === 'user') {
    return <ReactMarkdown>{content}</ReactMarkdown>;
  }

  const suggestion = parseSuggestion(content);
  if (suggestion) {
    return (
      <TickerSuggestion suggested={suggestion.suggested} original={suggestion.original} onAccept={onSend} />
    );
  }

  if (content.trim().startsWith('<!DOCTYPE html>')) {
    return <HtmlArtifact html={content} />;
  }

  if (content.includes(DOWNLOAD_OFFER)) {
    return <DownloadButtons content={content} />;
  }

  const sections = parseLivetradingSections(content);
  if (sections) {
    return <LivetradingSections sections={sections} />;
  }

  return <ReactMarkdown>{content}</ReactMarkdown>;
}
