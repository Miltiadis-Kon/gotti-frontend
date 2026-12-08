"use client";

import React, { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Search,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  BarChart3,
  Users,
  Zap,
  Sparkles,
  RefreshCw,
  SlidersHorizontal,
  DollarSign,
  ArrowUpRight,
  ArrowDownRight
} from "lucide-react";
import {
  getStockEvaluation,
  getPriceHistory,
  CompleteStockEvaluation,
  PricePoint
} from "@/lib/stock-evaluation-service";
import { errorMessage } from "@/lib/auth";
import { EvaluationAuditCard } from "@/components/evaluation/evaluation-audit-card";
import { QuarterlyFinancialsMatrix } from "@/components/evaluation/quarterly-financials-matrix";
import { PeerCompetitorsBenchmarking } from "@/components/evaluation/peer-competitors-benchmarking";
import { NewsWireCatalystIntelligence } from "@/components/evaluation/news-wire-catalyst-intelligence";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";

const POPULAR_TICKERS = ["NVDA", "AAPL", "MSFT", "TSLA", "MSTR", "PLTR", "AMD", "COIN"];

// UI timeframe -> yfinance period accepted by /v2/api/chart/{ticker}
const TIMEFRAME_TO_PERIOD: Record<string, string> = { "1D": "1d", "1W": "5d", "1M": "1mo", "3M": "3mo", "1Y": "1y" };

export default function EvaluationContent() {
  const [ticker, setTicker] = useState<string>("NVDA");
  const [searchInput, setSearchInput] = useState<string>("NVDA");
  const [evaluation, setEvaluation] = useState<CompleteStockEvaluation | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [chartTimeframe, setChartTimeframe] = useState<string>("1M");
  const [activeTab, setActiveTab] = useState<string>("all");
  const [priceHistory, setPriceHistory] = useState<PricePoint[]>([]);
  const [priceError, setPriceError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    setEvaluation(null);
    getStockEvaluation(ticker, controller.signal)
      .then((data) => setEvaluation(data))
      .catch((err) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(err, "Evaluation service unavailable."));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [ticker, reloadKey]);

  // Real price history from Stock Alchemist (/v2/api/chart); no synthetic series.
  useEffect(() => {
    const controller = new AbortController();
    const period = TIMEFRAME_TO_PERIOD[chartTimeframe] || "1mo";
    setPriceError(null);
    getPriceHistory(ticker, period, controller.signal)
      .then((points) => setPriceHistory(points))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setPriceHistory([]);
        setPriceError(errorMessage(err, "Price history unavailable."));
      });
    return () => controller.abort();
  }, [ticker, chartTimeframe]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim()) {
      setTicker(searchInput.trim().toUpperCase());
    }
  };

  const handleQuickSelect = (sym: string) => {
    setSearchInput(sym);
    setTicker(sym);
  };

  const chartData = React.useMemo(
    () =>
      priceHistory.map((p) => ({
        time:
          typeof p.time === "number"
            ? new Date(p.time * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
            : p.time,
        price: p.close
      })),
    [priceHistory]
  );

  const minPrice = chartData.length > 0 ? Math.min(...chartData.map((d) => d.price)) * 0.98 : 0;
  const maxPrice = chartData.length > 0 ? Math.max(...chartData.map((d) => d.price)) * 1.02 : 100;

  return (
    <div className="flex min-h-screen w-full flex-col space-y-6 pb-12">
      {/* Top Header & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
            Institutional Stock Evaluation
            <Badge variant="outline" className="text-xs font-semibold bg-primary/10 text-primary border-primary/30">
              Refinitiv &amp; Gemini AI
            </Badge>
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Institutional fundamental valuation, 8-point due diligence, financial matrix, peer ranking, and real-time catalyst intelligence.
          </p>
        </div>

        {/* Ticker Search Form */}
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
          <div className="relative w-48 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Enter ticker (e.g. NVDA)"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value.toUpperCase())}
              className="pl-9 pr-3 text-xs sm:text-sm font-semibold uppercase tracking-wider bg-card/60 border-border/70"
            />
          </div>
          <Button type="submit" size="sm" className="gap-1.5 font-semibold text-xs shadow-sm">
            <Search className="h-3.5 w-3.5" />
            Evaluate
          </Button>
        </form>
      </div>

      {/* Popular Universe Quick Chips */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground/80 flex items-center gap-1">
          <SlidersHorizontal className="h-3 w-3" /> Quick Select:
        </span>
        {POPULAR_TICKERS.map((sym) => (
          <button
            key={sym}
            type="button"
            onClick={() => handleQuickSelect(sym)}
            className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all ${
              ticker === sym
                ? "bg-primary text-primary-foreground shadow-xs"
                : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {sym}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-16 flex flex-col items-center justify-center space-y-3 rounded-2xl border border-border/60 bg-card/40">
          <RefreshCw className="h-8 w-8 text-primary animate-spin" />
          <p className="text-sm font-semibold text-foreground">Running institutional evaluation for {ticker}...</p>
        </div>
      ) : loadError ? (
        <div className="p-10 flex flex-col items-center justify-center space-y-2 rounded-2xl border border-rose-500/30 bg-rose-500/5 text-center">
          <p className="text-sm font-semibold text-foreground">Evaluation unavailable for {ticker}</p>
          <p className="text-xs text-muted-foreground max-w-lg">{loadError}</p>
          <Button size="sm" variant="outline" className="mt-2 text-xs" onClick={() => setReloadKey((k) => k + 1)}>
            Retry
          </Button>
        </div>
      ) : evaluation ? (
        <div className="space-y-6">
          {/* Ticker Hero Header Banner */}
          <Card className="border-border/60 bg-card/70 backdrop-blur-md shadow-sm overflow-hidden">
            <CardContent className="p-5 sm:p-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                {/* Left: Ticker Info & Description */}
                <div className="flex items-start gap-4">
                  <Avatar className="h-12 w-12 border-2 border-border/60 rounded-xl">
                    <AvatarFallback className="font-bold text-base bg-primary/10 text-primary">
                      {evaluation.ticker.slice(0, 2)}
                    </AvatarFallback>
                  </Avatar>

                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-2xl font-extrabold tracking-tight text-foreground">
                        {evaluation.ticker}
                      </h2>
                      <span className="text-base text-muted-foreground font-medium">
                        {evaluation.companyName}
                      </span>
                      <Badge variant="outline" className="text-xs bg-muted/40 font-medium">
                        {evaluation.sector}
                      </Badge>
                      <Badge variant="secondary" className="text-xs font-medium">
                        {evaluation.industry}
                      </Badge>
                    </div>
                  </div>
                </div>

                {/* Right: Pricing, Day Change & Recommendation */}
                <div className="flex flex-wrap items-center gap-4 sm:gap-6 bg-muted/25 p-3.5 rounded-xl border border-border/50">
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider block">
                      Current Price
                    </span>
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl font-black text-foreground">
                        {evaluation.currentPrice !== null ? `$${evaluation.currentPrice.toFixed(2)}` : "N/A"}
                      </span>
                      {evaluation.changePct !== null && (
                        <span
                          className={`text-xs font-bold flex items-center ${
                            evaluation.changePct >= 0 ? "text-emerald-500" : "text-rose-500"
                          }`}
                        >
                          {evaluation.changePct >= 0 ? (
                            <ArrowUpRight className="h-3.5 w-3.5 inline" />
                          ) : (
                            <ArrowDownRight className="h-3.5 w-3.5 inline" />
                          )}
                          {evaluation.changePct >= 0 ? `+${evaluation.changePct.toFixed(2)}%` : `${evaluation.changePct.toFixed(2)}%`}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="hidden sm:block border-l border-border/60 pl-4 space-y-0.5 text-xs">
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Market Cap:</span>
                      <span className="font-bold text-foreground">{evaluation.marketCapFormatted}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">P/E Ratio:</span>
                      <span className="font-bold text-foreground">
                        {evaluation.peRatio ? `${evaluation.peRatio.toFixed(1)}x` : "N/A"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Beta:</span>
                      <span className="font-bold text-foreground">
                        {evaluation.beta ? evaluation.beta.toFixed(2) : "N/A"}
                      </span>
                    </div>
                  </div>

                  <div className="border-l border-border/60 pl-4">
                    <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider block">
                      Gotti AI Verdict
                    </span>
                    <Badge
                      className={`text-xs font-bold mt-1 ${
                        evaluation.audit.recommendation.includes("BUY")
                          ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                          : evaluation.audit.recommendation.includes("SELL")
                          ? "bg-rose-600 hover:bg-rose-700 text-white"
                          : "bg-amber-600 hover:bg-amber-700 text-white"
                      }`}
                    >
                      {evaluation.audit.recommendation}
                    </Badge>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Interactive Chart Row */}
          <Card className="border-border/60 bg-card/60 backdrop-blur-md shadow-sm">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-semibold">
                    Historical Price Dynamics &amp; Trend Channel
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {priceError ? `Price history unavailable: ${priceError}` : "Closing prices from the Stock Alchemist market data feed"}
                  </CardDescription>
                </div>

                <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-lg border border-border/50 text-xs">
                  {["1D", "1W", "1M", "3M", "1Y"].map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setChartTimeframe(tf)}
                      className={`px-2 py-0.5 rounded text-xs font-semibold transition-colors ${
                        chartTimeframe === tf
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>

            <CardContent>
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id="priceGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} vertical={false} />
                    <XAxis dataKey="time" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} axisLine={false} />
                    <YAxis
                      domain={[minPrice, maxPrice]}
                      tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                      axisLine={false}
                      orientation="right"
                      tickFormatter={(val) => `$${val.toFixed(0)}`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "rgba(15, 23, 42, 0.9)",
                        borderColor: "rgba(255, 255, 255, 0.1)",
                        borderRadius: "8px",
                        fontSize: "12px"
                      }}
                      formatter={(val: any) => [`$${Number(val).toFixed(2)}`, "Price"]}
                    />
                    <Area
                      type="monotone"
                      dataKey="price"
                      stroke="hsl(var(--primary))"
                      strokeWidth={2}
                      fill="url(#priceGradient)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          {/* Section Navigation Tabs */}
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-6">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <TabsList className="bg-muted/50 p-1">
                <TabsTrigger value="all" className="gap-1.5 text-xs font-semibold">
                  <Sparkles className="h-3.5 w-3.5" /> Full Analysis
                </TabsTrigger>
                <TabsTrigger value="audit" className="gap-1.5 text-xs font-semibold">
                  <ShieldCheck className="h-3.5 w-3.5" /> 8-Point Audit
                </TabsTrigger>
                <TabsTrigger value="financials" className="gap-1.5 text-xs font-semibold">
                  <BarChart3 className="h-3.5 w-3.5" /> 3-Quarter Matrix
                </TabsTrigger>
                <TabsTrigger value="peers" className="gap-1.5 text-xs font-semibold">
                  <Users className="h-3.5 w-3.5" /> Peer Benchmarking
                </TabsTrigger>
                <TabsTrigger value="news" className="gap-1.5 text-xs font-semibold">
                  <Zap className="h-3.5 w-3.5" /> News Wire &amp; AI
                </TabsTrigger>
              </TabsList>
            </div>

            {/* TAB: ALL (Stacked Comprehensive View) */}
            <TabsContent value="all" className="space-y-8 mt-0">
              {/* Pillar 1: 8-Point Institutional Due Diligence Audit */}
              <EvaluationAuditCard audit={evaluation.audit} ticker={evaluation.ticker} />

              {/* Pillar 2: Past 3 Quarters Financial Matrix */}
              <QuarterlyFinancialsMatrix quarters={evaluation.quarters} ticker={evaluation.ticker} />

              {/* Pillar 3: Direct Sector Competitors Benchmarking */}
              <PeerCompetitorsBenchmarking peers={evaluation.peers} targetTicker={evaluation.ticker} />

              {/* Pillar 4: Live News Wire & AI Catalyst Intelligence */}
              <NewsWireCatalystIntelligence
                ticker={evaluation.ticker}
                nextEarnings={evaluation.nextEarnings}
                news={evaluation.news}
              />
            </TabsContent>

            {/* TAB: AUDIT */}
            <TabsContent value="audit" className="mt-0">
              <EvaluationAuditCard audit={evaluation.audit} ticker={evaluation.ticker} />
            </TabsContent>

            {/* TAB: FINANCIALS */}
            <TabsContent value="financials" className="mt-0">
              <QuarterlyFinancialsMatrix quarters={evaluation.quarters} ticker={evaluation.ticker} />
            </TabsContent>

            {/* TAB: PEERS */}
            <TabsContent value="peers" className="mt-0">
              <PeerCompetitorsBenchmarking peers={evaluation.peers} targetTicker={evaluation.ticker} />
            </TabsContent>

            {/* TAB: NEWS */}
            <TabsContent value="news" className="mt-0">
              <NewsWireCatalystIntelligence
                ticker={evaluation.ticker}
                nextEarnings={evaluation.nextEarnings}
                news={evaluation.news}
              />
            </TabsContent>
          </Tabs>

          {/* Institutional Compliance & Source Provenance Footer */}
          <footer className="p-4 rounded-xl border border-border/50 bg-muted/20 text-center text-xs text-muted-foreground">
            Stock Alchemist Institutional Engine • Refinitiv LSEG Real-Time Feeds • SEC EDGAR 10-K/10-Q XBRL Audits • Google Gemini Multi-Agent Catalyst Intelligence
          </footer>
        </div>
      ) : null}
    </div>
  );
}
