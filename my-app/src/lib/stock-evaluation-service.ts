/**
 * Stock Evaluation service — Stock Alchemist institutional API (/v2/api/*, via /api/proxy/alchemist).
 *
 * Maps the API's snake_case payloads to the camelCase view types used by the evaluation UI:
 * 1. 8-Point Institutional Due Diligence Audit + 3-scenario valuation (decision_maker.py)
 * 2. Past quarters financial matrix
 * 3. Sector peer benchmarking
 * 4. News wire + optional Gemini catalyst analysis
 *
 * There is no offline / synthetic fallback: when the evaluation cannot be fetched the caller gets
 * an error and shows an error state. Optional sections (quarters, peers, news, price summary)
 * are simply empty / null when their endpoint fails.
 */

import { getStockAlchemistUrl } from "@/lib/api-config";
import { apiFetch } from "@/lib/auth";

export interface InstitutionalAuditCheckpoint {
  id: number;
  checkpoint: string;
  criteria: string;
  status: "PASS" | "FLAG" | "NEUTRAL";
  details: string;
}

export interface ScenarioCase {
  target: number;
  prob: number;
}

export interface ScenarioMatrix {
  currentPrice: number;
  bull: ScenarioCase & { gainPct: number };
  base: ScenarioCase & { gainPct: number };
  bear: ScenarioCase & { lossPct: number };
  expectedValue: number;
  expectedReturnPct: number;
  winLossRatio: number;
  asymmetryGrade: string;
  reverseDcfImpliedGrowth?: number;
  expectationGapPct?: number;
}

export interface InstitutionalAuditData {
  passCount: number;
  flagCount: number;
  totalCheckpoints: number;
  recommendation: string;
  finalScore: number;
  confidence: number;
  auditItems: InstitutionalAuditCheckpoint[];
  scenarioMatrix: ScenarioMatrix | null;
}

export interface QuarterlyReportData {
  quarterLabel: string;
  periodEndDate: string;
  revenue: number; // in USD
  revenueFormatted: string;
  qoqRevGrowth?: number;
  yoyRevGrowth?: number;
  grossProfit: number;
  grossMargin: number; // %
  ebit: number;
  operatingMargin: number; // %
  netIncome: number;
  netMargin: number; // %
  cfo: number;
  fcf: number;
  fcfMargin: number; // %
  cfoToNi: number; // ratio
  cashQualityVerdict: string;
  marginDeltaBps?: number;
  marginTrajectory: string;
  epsActual?: number;
  epsEstimate?: number;
  epsDifference?: number;
  epsSurprisePct?: number;
  surpriseGrade: string;
  evaluationScore: number;
  evaluationVerdict: "EXCEEDED TARGET" | "MET EXPECTATIONS" | "BELOW TARGET";
  verdictBadge: "PASS" | "NEUTRAL" | "FLAG";
}

export interface PeerBenchmarkData {
  ticker: string;
  name: string;
  marketCap: number; // in USD
  marketCapFormatted: string;
  peRatio?: number | null;
  evEbitda?: number | null;
  roic?: number | null; // %
  revenueGrowth?: number | null; // %
  isTargetStock?: boolean;
}

export type NewsSentiment = "BULLISH" | "BEARISH" | "NEUTRAL";

export interface NewsWireArticle {
  index: number;
  storyId: string;
  headline: string;
  dateTime: string;
  source: string;
  url?: string;
  hasFullBody: boolean;
  body: string;
  bodyLengthChars: number;
  geminiEvaluated: boolean;
  geminiRating: number | null; // 1 to 5, null until analyzed
  geminiSentiment: NewsSentiment | null;
  catalystType: string | null;
  riskLevel: string | null;
  reasoning: string | null;
  keyPhrase: string | null;
}

export interface NewsSummary {
  overallSentiment: NewsSentiment | null; // null until articles are analyzed
  averageRating: number | null;
  distribution: { bullish: number; neutral: number; bearish: number };
  articles: NewsWireArticle[];
}

export interface NextEarningsSchedule {
  date: string | null;
  formattedDate: string;
  daysRemaining: number | null;
  expectedEps: number | null;
  expectedRevenue: string | null;
  source: string;
  verified: boolean;
}

export interface CompleteStockEvaluation {
  ticker: string;
  companyName: string;
  sector: string;
  industry: string;
  currentPrice: number | null;
  previousClose: number | null;
  changePct: number | null;
  high52w: number | null;
  low52w: number | null;
  marketCapFormatted: string;
  peRatio: number | null;
  beta: number | null;
  audit: InstitutionalAuditData;
  quarters: QuarterlyReportData[];
  peers: PeerBenchmarkData[];
  nextEarnings: NextEarningsSchedule;
  news: NewsSummary;
}

export interface PricePoint {
  time: string | number;
  close: number;
}

// ------------------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------------------

const v2 = () => `${getStockAlchemistUrl()}/v2/api`;

/** Finite number or undefined (the API sends null / NaN-sanitized values for missing metrics). */
function optNum(value: unknown): number | undefined {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
}

function nullableNum(value: unknown): number | null {
  return optNum(value) ?? null;
}

function str(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function formatBigUSD(value: number | undefined): string {
  if (value === undefined) return "N/A";
  const abs = Math.abs(value);
  if (abs >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  return `$${value.toFixed(0)}`;
}

function sentiment(value: unknown): NewsSentiment | null {
  const s = typeof value === "string" ? value.toUpperCase() : "";
  return s === "BULLISH" || s === "BEARISH" || s === "NEUTRAL" ? s : null;
}

async function optionalJson<T>(url: string, signal: AbortSignal): Promise<T | null> {
  try {
    return await apiFetch<T>(url, { signal, skipAuthRedirect: true });
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------------------
// Mappers (snake_case API -> camelCase view types)
// ------------------------------------------------------------------------------

/** decision_maker._build_scenario_matrix: bull/base {target, gain_pct, prob}, bear {target, loss_pct, prob}. */
export function mapScenarioMatrix(scen: any): ScenarioMatrix | null {
  if (!scen || typeof scen !== "object") return null;
  const currentPrice = optNum(scen.current_price);
  const bullTarget = optNum(scen.bull?.target);
  const baseTarget = optNum(scen.base?.target);
  const bearTarget = optNum(scen.bear?.target);
  const bullGain = optNum(scen.bull?.gain_pct);
  const baseGain = optNum(scen.base?.gain_pct);
  const bearLoss = optNum(scen.bear?.loss_pct);
  const expectedValue = optNum(scen.expected_value);
  const expectedReturnPct = optNum(scen.expected_return_pct);
  const winLossRatio = optNum(scen.win_loss_ratio);
  if (
    currentPrice === undefined ||
    bullTarget === undefined ||
    baseTarget === undefined ||
    bearTarget === undefined ||
    bullGain === undefined ||
    baseGain === undefined ||
    bearLoss === undefined ||
    expectedValue === undefined ||
    expectedReturnPct === undefined ||
    winLossRatio === undefined
  ) {
    return null;
  }
  return {
    currentPrice,
    bull: { target: bullTarget, gainPct: bullGain, prob: optNum(scen.bull?.prob) ?? 0 },
    base: { target: baseTarget, gainPct: baseGain, prob: optNum(scen.base?.prob) ?? 0 },
    bear: { target: bearTarget, lossPct: bearLoss, prob: optNum(scen.bear?.prob) ?? 0 },
    expectedValue,
    expectedReturnPct,
    winLossRatio,
    asymmetryGrade: str(scen.asymmetry_grade, "N/A"),
    reverseDcfImpliedGrowth: optNum(scen.reverse_dcf_implied_growth),
    expectationGapPct: optNum(scen.expectation_gap_pct),
  };
}

function mapAudit(evalData: any): InstitutionalAuditData {
  const audit = evalData?.institutional_audit || {};
  const auditItems: InstitutionalAuditCheckpoint[] = (Array.isArray(audit.audit_items) ? audit.audit_items : []).map(
    (it: any, idx: number) => ({
      id: idx + 1,
      checkpoint: str(it?.checkpoint, `Checkpoint ${idx + 1}`),
      criteria: str(it?.criteria, ""),
      status: it?.status === "PASS" || it?.status === "FLAG" ? it.status : "NEUTRAL",
      details: str(it?.details, ""),
    })
  );
  return {
    passCount: optNum(audit.pass_count) ?? auditItems.filter((a) => a.status === "PASS").length,
    flagCount: optNum(audit.flag_count) ?? auditItems.filter((a) => a.status === "FLAG").length,
    totalCheckpoints: auditItems.length,
    recommendation: str(evalData?.recommendation, "N/A"),
    finalScore: optNum(evalData?.final_score) ?? 0,
    confidence: optNum(evalData?.confidence) ?? 0,
    auditItems,
    scenarioMatrix: mapScenarioMatrix(evalData?.scenario_matrix),
  };
}

function mapQuarter(q: any): QuarterlyReportData {
  const revenue = optNum(q?.revenue);
  const verdict = q?.evaluation_verdict;
  const badge = q?.verdict_badge;
  return {
    quarterLabel: str(q?.quarter_label, "N/A"),
    periodEndDate: str(q?.period_end_date, ""),
    revenue: revenue ?? 0,
    revenueFormatted: formatBigUSD(revenue),
    qoqRevGrowth: optNum(q?.qoq_rev_growth),
    yoyRevGrowth: optNum(q?.yoy_rev_growth),
    grossProfit: optNum(q?.gross_profit) ?? 0,
    grossMargin: optNum(q?.gross_margin) ?? 0,
    ebit: optNum(q?.ebit) ?? 0,
    operatingMargin: optNum(q?.operating_margin) ?? 0,
    netIncome: optNum(q?.net_income) ?? 0,
    netMargin: optNum(q?.net_margin) ?? 0,
    cfo: optNum(q?.cfo) ?? 0,
    fcf: optNum(q?.fcf) ?? 0,
    fcfMargin: optNum(q?.fcf_margin) ?? 0,
    cfoToNi: optNum(q?.cfo_to_ni) ?? 0,
    cashQualityVerdict: str(q?.cash_quality_verdict, "N/A"),
    marginDeltaBps: optNum(q?.margin_delta_bps),
    marginTrajectory: str(q?.margin_trajectory, "N/A"),
    epsActual: optNum(q?.eps_actual),
    epsEstimate: optNum(q?.eps_estimate),
    epsDifference: optNum(q?.eps_difference),
    epsSurprisePct: optNum(q?.eps_surprise_pct),
    surpriseGrade: str(q?.surprise_grade, "N/A"),
    evaluationScore: optNum(q?.evaluation_score) ?? 0,
    evaluationVerdict:
      verdict === "EXCEEDED TARGET" || verdict === "BELOW TARGET" ? verdict : "MET EXPECTATIONS",
    verdictBadge: badge === "PASS" || badge === "FLAG" ? badge : "NEUTRAL",
  };
}

function mapPeer(p: any, targetTicker: string): PeerBenchmarkData {
  const ticker = str(p?.ticker, "?");
  const marketCap = optNum(p?.market_cap);
  return {
    ticker,
    name: str(p?.name, ticker),
    marketCap: marketCap ?? 0,
    marketCapFormatted: formatBigUSD(marketCap),
    peRatio: nullableNum(p?.pe_ratio),
    evEbitda: nullableNum(p?.ev_ebitda),
    roic: nullableNum(p?.roic),
    revenueGrowth: nullableNum(p?.revenue_growth),
    isTargetStock: ticker.toUpperCase() === targetTicker.toUpperCase(),
  };
}

/** /api/news/{ticker} and /api/news/analyze-all/{ticker} article shape. */
export function mapNewsArticle(art: any, idx: number): NewsWireArticle {
  const headline = str(art?.headline, "No headline");
  const body = str(art?.body, headline);
  const rating = optNum(art?.gemini_rating);
  return {
    index: optNum(art?.index) ?? idx + 1,
    storyId: str(art?.story_id, `story-${idx}`),
    headline,
    dateTime: str(art?.dateTime, ""),
    source: str(art?.source, "WIRE"),
    url: typeof art?.url === "string" && art.url ? art.url : undefined,
    hasFullBody: Boolean(art?.has_full_body),
    body,
    bodyLengthChars: optNum(art?.body_length_chars) ?? body.length,
    geminiEvaluated: art?.gemini_evaluated === true && rating !== undefined,
    geminiRating: rating ?? null,
    geminiSentiment: sentiment(art?.gemini_sentiment),
    catalystType: typeof art?.catalyst_type === "string" ? art.catalyst_type : null,
    riskLevel: typeof art?.risk_level === "string" ? art.risk_level : null,
    reasoning: typeof art?.reasoning === "string" ? art.reasoning : null,
    keyPhrase: typeof art?.key_phrase === "string" ? art.key_phrase : null,
  };
}

/** Back to the snake_case shape the analyze-all endpoint expects (it echoes these fields back). */
function toApiArticle(a: NewsWireArticle) {
  return {
    index: a.index,
    story_id: a.storyId,
    headline: a.headline,
    dateTime: a.dateTime,
    source: a.source,
    url: a.url ?? null,
    has_full_body: a.hasFullBody,
    body: a.body,
    body_length_chars: a.bodyLengthChars,
  };
}

/** Aggregate sentiment over the analyzed articles (same thresholds as the alchemist endpoint). */
export function summarizeNews(articles: NewsWireArticle[]): NewsSummary {
  const rated = articles.filter((a) => a.geminiEvaluated && a.geminiRating !== null);
  const bullish = rated.filter((a) => (a.geminiRating as number) >= 4).length;
  const bearish = rated.filter((a) => (a.geminiRating as number) <= 2).length;
  const neutral = rated.length - bullish - bearish;
  const averageRating = rated.length
    ? rated.reduce((sum, a) => sum + (a.geminiRating as number), 0) / rated.length
    : null;
  const overallSentiment: NewsSentiment | null =
    averageRating === null ? null : averageRating >= 3.6 ? "BULLISH" : averageRating <= 2.4 ? "BEARISH" : "NEUTRAL";
  return { overallSentiment, averageRating, distribution: { bullish, neutral, bearish }, articles };
}

function mapNextEarnings(n: any): NextEarningsSchedule {
  const date = typeof n?.date === "string" && n.date ? n.date : null;
  const expectedRevenue = optNum(n?.expected_revenue);
  return {
    date,
    formattedDate: date ? `Scheduled: ${date}` : "Date TBA",
    daysRemaining: nullableNum(n?.days_remaining),
    expectedEps: nullableNum(n?.expected_eps),
    expectedRevenue: expectedRevenue !== undefined ? formatBigUSD(expectedRevenue) : null,
    source: str(n?.source, "Unknown"),
    verified: Boolean(date),
  };
}

// ------------------------------------------------------------------------------
// Public API
// ------------------------------------------------------------------------------

/**
 * Fetch the full evaluation. Throws (ApiError / Error) when the core evaluation is unavailable —
 * callers must show an error state; nothing is synthesized.
 */
export async function getStockEvaluation(ticker: string, signal?: AbortSignal): Promise<CompleteStockEvaluation> {
  const clean = encodeURIComponent(ticker.toUpperCase().trim());
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120_000);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const [evalData, qData, pData, nData, chartData] = await Promise.all([
      apiFetch<any>(`${v2()}/evaluate/${clean}`, { signal: controller.signal, skipAuthRedirect: true }),
      optionalJson<any>(`${v2()}/quarters/${clean}`, controller.signal),
      optionalJson<any>(`${v2()}/peers/${clean}`, controller.signal),
      optionalJson<any>(`${v2()}/news/${clean}`, controller.signal),
      optionalJson<any>(`${v2()}/chart/${clean}?timeframe=1y`, controller.signal),
    ]);
    if (!evalData || evalData.recommendation === "ERROR") {
      throw new Error(`No evaluation available for ${decodeURIComponent(clean)}`);
    }

    const symbol = str(evalData.ticker, decodeURIComponent(clean));
    const summary = chartData?.summary || {};
    const marketCap = optNum(summary.market_cap);
    const articles = (Array.isArray(nData?.articles) ? nData.articles : []).map(mapNewsArticle);

    return {
      ticker: symbol,
      companyName: str(evalData.company_name, str(summary.company_name, symbol)),
      sector: str(evalData.sector, str(summary.sector, "Unknown")),
      industry: str(evalData.industry, str(summary.industry, "Unknown")),
      currentPrice: nullableNum(summary.current_price) ?? nullableNum(evalData.current_price),
      previousClose: nullableNum(summary.previous_close),
      changePct: nullableNum(summary.change_pct),
      high52w: nullableNum(summary.high_52w),
      low52w: nullableNum(summary.low_52w),
      marketCapFormatted: formatBigUSD(marketCap),
      peRatio: nullableNum(summary.pe_ratio),
      beta: nullableNum(summary.beta),
      audit: mapAudit(evalData),
      quarters: (Array.isArray(qData?.quarters) ? qData.quarters : []).map(mapQuarter),
      peers: (Array.isArray(pData?.peers) ? pData.peers : []).map((p: any) => mapPeer(p, symbol)),
      nextEarnings: mapNextEarnings(nData?.next_earnings),
      news: summarizeNews(articles),
    };
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}

/** Real OHLC history from /v2/api/chart/{ticker}. timeframe: 1d | 5d | 1mo | 3mo | 1y ... */
export async function getPriceHistory(ticker: string, timeframe: string, signal?: AbortSignal): Promise<PricePoint[]> {
  const clean = encodeURIComponent(ticker.toUpperCase().trim());
  const data = await apiFetch<any>(`${v2()}/chart/${clean}?timeframe=${encodeURIComponent(timeframe)}`, {
    signal,
    skipAuthRedirect: true,
  });
  const candles = Array.isArray(data?.candlesticks) ? data.candlesticks : [];
  return candles
    .map((c: any) => ({ time: c?.time, close: optNum(c?.close) }))
    .filter((c: { time: unknown; close: number | undefined }): c is PricePoint => c.close !== undefined && c.time !== undefined);
}

/**
 * Run Gemini catalyst analysis on articles (POST /v2/api/news/analyze-all/{ticker}).
 * Requires a logged-in user; the Next.js proxy adds the service key server-side.
 */
export async function analyzeNewsArticles(ticker: string, articles: NewsWireArticle[]): Promise<NewsWireArticle[]> {
  const clean = encodeURIComponent(ticker.toUpperCase().trim());
  const data = await apiFetch<any>(`${v2()}/news/analyze-all/${clean}`, {
    method: "POST",
    body: JSON.stringify({ articles: articles.map(toApiArticle) }),
  });
  return (Array.isArray(data?.articles) ? data.articles : []).map(mapNewsArticle);
}
