"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DollarSign,
  ChefHat,
  TrendingUp,
  Activity
} from "lucide-react";
import { RISK_PROFILES } from "@/lib/risk-assessment-data";
import { EMPTY_SUB_ACCOUNT, subAccountDetailsPath } from "@/lib/user-store-service";
import { useActiveSubAccount, usePolledApi } from "@/components/providers/gotti-data-provider";
import { formatUSD } from "@/lib/format";
import { RiskLevel, SubAccount } from "@/types/risk-profile";

interface DashboardNotesProps {
  subAccount?: SubAccount;
}

export function DashboardNotes({ subAccount }: DashboardNotesProps) {
  const contextAccount = useActiveSubAccount();
  const activeAccount = subAccount || contextAccount || EMPTY_SUB_ACCOUNT;
  const details = usePolledApi<{ metrics?: { winRate?: string; tradeRatio?: string } }>(
    activeAccount.id ? subAccountDetailsPath(activeAccount.id) : null
  );
  const liveMetrics = details.data?.metrics?.winRate && details.data.metrics.tradeRatio
    ? { winRate: details.data.metrics.winRate, tradeRatio: details.data.metrics.tradeRatio }
    : null;



  const profile = RISK_PROFILES[activeAccount.riskLevel];
  const color = profile.color;

  // Level-specific statistical benchmarks fallback
  const winRateMap: Record<RiskLevel, { rate: string; ratio: string; sub: string }> = {
    1: { rate: "88%", ratio: "44/50", sub: "Ultra-high stability & dividend capture" },
    2: { rate: "74%", ratio: "37/50", sub: "Large/mid-cap growth & momentum rebalancing" },
    3: { rate: "62%", ratio: "31/50", sub: "High-beta breakouts & tactical momentum" }
  };

  const volatilityMap: Record<RiskLevel, { vol: string; beta: string; status: string }> = {
    1: { vol: "< 22%", beta: "< 0.75", status: "Boomer Haven • Capital preservation & reliable dividends" },
    2: { vol: "22%–48%", beta: "0.85–1.25", status: "Steady Grind • Systematic trend & sector momentum" },
    3: { vol: "> 48%", beta: "> 1.35", status: "Diamond Hands • High-beta breakouts & asymmetric alpha" }
  };

  const winStats = winRateMap[activeAccount.riskLevel] || winRateMap[2];
  const volStats = volatilityMap[activeAccount.riskLevel] || volatilityMap[2];

  const cardBorderStyle = {
    borderColor: `${color}60`,
    boxShadow: `0 0 12px ${color}10`
  };

  return (
    <div className="grid gap-4 md:grid-cols-2 md:gap-6 lg:grid-cols-4">
      {/* Card 1: Account Balance / Goal */}
      <Card
        className="border-2 shadow-sm bg-card hover:shadow-md transition-all"
        style={cardBorderStyle}
      >
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Account Balance / Goal
          </CardTitle>
          <div
            className="flex h-7 w-7 items-center justify-center rounded-lg border"
            style={{ backgroundColor: `${color}15`, borderColor: `${color}40`, color }}
          >
            <DollarSign className="h-4 w-4" />
          </div>
        </CardHeader>
        <CardContent className="space-y-1">
          <div className="text-xl sm:text-2xl font-extrabold font-mono text-foreground">
            {formatUSD(activeAccount.currentValue)}
          </div>
          <div className="text-[11px] text-muted-foreground flex items-center justify-between pt-0.5 border-t border-border/40">
            <span>Cash: <strong className="text-foreground font-mono">{formatUSD((activeAccount.cashBalance || 0))}</strong></span>
            <span>Invested: <strong className="text-foreground font-mono">{formatUSD((activeAccount.investedAmount || 0))}</strong></span>
          </div>
        </CardContent>
      </Card>

      {/* Card 2: Profitable Trades */}
      <Card
        className="border-2 shadow-sm bg-card hover:shadow-md transition-all"
        style={cardBorderStyle}
      >
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Systematic Win Rate
          </CardTitle>
          <div
            className="flex h-7 w-7 items-center justify-center rounded-lg border"
            style={{ backgroundColor: `${color}15`, borderColor: `${color}40`, color }}
          >
            <ChefHat className="h-4 w-4" />
          </div>
        </CardHeader>
        <CardContent className="space-y-1">
          <div className="text-xl sm:text-2xl font-extrabold font-mono text-foreground">
            {liveMetrics?.winRate || winStats.rate}
          </div>
          <p className="text-xs text-muted-foreground leading-snug">
            Gotti executed <strong className="text-foreground">{liveMetrics?.tradeRatio || winStats.ratio}</strong> profitable trades for {activeAccount.name}.
          </p>
        </CardContent>
      </Card>

      {/* Card 3: Account Growth / PnL */}
      <Card
        className="border-2 shadow-sm bg-card hover:shadow-md transition-all"
        style={cardBorderStyle}
      >
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Account Growth (PnL)
          </CardTitle>
          <div
            className="flex h-7 w-7 items-center justify-center rounded-lg border"
            style={{ backgroundColor: `${color}15`, borderColor: `${color}40`, color }}
          >
            <TrendingUp className="h-4 w-4" />
          </div>
        </CardHeader>
        <CardContent className="space-y-1">
          <div
            className="text-xl sm:text-2xl font-extrabold font-mono"
            style={{ color: activeAccount.pnl >= 0 ? color : "hsl(var(--destructive))" }}
          >
            {activeAccount.pnl >= 0 ? "+" : ""}{formatUSD(activeAccount.pnl)}
          </div>
          <p className="text-xs text-muted-foreground">
            <strong className="text-foreground font-semibold">
              {activeAccount.pnlPercentage >= 0 ? "+" : ""}{activeAccount.pnlPercentage.toFixed(2)}%
            </strong> yield on {formatUSD(activeAccount.allocatedCapital)} allocated.
          </p>
        </CardContent>
      </Card>

      {/* Card 4: Risk & Volatility */}
      <Card
        className="border-2 shadow-sm bg-card hover:shadow-md transition-all"
        style={cardBorderStyle}
      >
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Strategy Volatility & Risk
          </CardTitle>
          <div
            className="flex h-7 w-7 items-center justify-center rounded-lg border"
            style={{ backgroundColor: `${color}15`, borderColor: `${color}40`, color }}
          >
            <Activity className="h-4 w-4" />
          </div>
        </CardHeader>
        <CardContent className="space-y-1">
          <div className="text-xl sm:text-2xl font-extrabold font-mono text-foreground">
            {volStats.vol}{" "}
            <span className="text-xs font-sans font-medium text-muted-foreground">
              (β {volStats.beta})
            </span>
          </div>
          <p className="text-xs text-muted-foreground leading-snug truncate" title={volStats.status}>
            {volStats.status}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
