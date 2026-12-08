/**
 * ==============================================================================
 * GOTTI USER / SUB-ACCOUNT / LEDGER API CLIENT
 * ==============================================================================
 *
 * The backend is the single source of truth for every balance. Nothing in this
 * module mutates money locally: each call goes to gotti-backend (via the
 * /api/proxy/backend route) with the user's bearer token, and a non-2xx answer
 * throws an ApiError carrying the backend's `detail`. Callers refresh the shared
 * polled data (GottiDataProvider.refreshAccountData) after a successful mutation.
 */

import { RiskLevel, RiskProfile, SubAccount } from "@/types/risk-profile";
import { UserProfile } from "@/types/user-data";
import { getBackendApiUrl } from "@/lib/api-config";
import { apiFetch, updateSessionUser } from "@/lib/auth";

// ==============================================================================
// ETF STRATEGY SPECIFICATIONS (LEVELS 1 TO 3)
// ==============================================================================

export const ETF_STRATEGIES: Record<RiskLevel, RiskProfile> = {
  1: {
    level: 1,
    strategyName: "Boomer Haven ETF",
    etfName: "Boomer Haven ETF",
    tagline: "Capital preservation, reliable dividends, zero stress.",
    targetVolatility: "β < 0.75",
    assetUniverse: "S&P 500 Dividend Aristocrats, Mega-Cap Value & Defensive Tech (KO, PG, JNJ, MSFT, AAPL)",
    detailedAssetUniverse: "S&P 500 Dividend Aristocrats, mega-cap defensive value, utility & healthcare titans.",
    turnoverStrategy: "Multi-year holding, quarterly rebalance drift, low turnover (<20% annual)",
    holdingStyle: "Multi-year holding, quarterly rebalance drift, low turnover (<20% annual)",
    targetReturn: "5% – 9%",
    bestFor: "Conservative / Capital Preservation with minimal downside.",
    scoreRange: "10 – 19 Points",
    minScore: 10,
    maxScore: 19,
    color: "#10b981", // emerald green
    badgeClass: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800",
    borderClass: "border-emerald-500",
    bgClass: "from-emerald-500/10 to-transparent",
    iconName: "ShieldCheck",
    description: "Conservative / Capital Preservation. Invests in S&P 500 Dividend Aristocrats and mega-cap blue chips with multi-year holding horizon.",
    sampleTickers: ["KO", "PG", "JNJ", "MSFT", "AAPL"]
  },
  2: {
    level: 2,
    strategyName: "Steady Grind ETF",
    etfName: "Steady Grind ETF",
    tagline: "Consistent compounding with systematic sector momentum.",
    targetVolatility: "β ≈ 0.85 - 1.25",
    assetUniverse: "Large & Mid-Cap Growth Leaders, Systematic Sector Momentum (QQQ, NVDA, META, AMD, ASML, TSM)",
    detailedAssetUniverse: "Large & mid-cap growth leaders, top-quartile sector momentum, systematic monthly rebalancing.",
    turnoverStrategy: "Multi-month trend holding with monthly momentum rebalancing (50%-100% annual)",
    holdingStyle: "Multi-month trend holding with monthly momentum rebalancing (50%-100% annual)",
    targetReturn: "10% – 18%",
    bestFor: "Moderate / Balanced Growth with disciplined market benchmark alpha.",
    scoreRange: "20 – 29 Points",
    minScore: 20,
    maxScore: 29,
    color: "#6366f1", // indigo / royal blue
    badgeClass: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20 dark:bg-indigo-950/40 dark:text-indigo-400 dark:border-indigo-800",
    borderClass: "border-indigo-500",
    bgClass: "from-indigo-500/10 to-transparent",
    iconName: "TrendingUp",
    description: "Moderate / Balanced Growth. Multi-month trend holding across large and mid-cap growth leaders with disciplined sector momentum filters.",
    sampleTickers: ["QQQ", "NVDA", "META", "AMD", "ASML", "TSM"]
  },
  3: {
    level: 3,
    strategyName: "Diamond Hands ETF",
    etfName: "Diamond Hands ETF",
    tagline: "High-beta equities, dynamic breakouts, and asymmetric alpha.",
    targetVolatility: "β > 1.35",
    assetUniverse: "High-Beta Equities, Emerging Small/Micro-Caps, Dynamic Breakout Stocks (MSTR, TSLA, PLTR, COIN, RIVN, MARA)",
    detailedAssetUniverse: "High-beta growth runners, emerging micro-caps, volatile breakout equities with rapid momentum execution.",
    turnoverStrategy: "High-turnover tactical swing allocation and daily/weekly breakouts (200%+ annual)",
    holdingStyle: "High-turnover tactical swing allocation and daily/weekly breakouts (200%+ annual)",
    targetReturn: "20%+",
    bestFor: "Aggressive / Speculative Alpha seeking maximum capital expansion.",
    scoreRange: "30 – 40 Points",
    minScore: 30,
    maxScore: 40,
    color: "#ef4444", // rose / crimson red
    badgeClass: "bg-rose-500/10 text-rose-600 border-rose-500/20 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800",
    borderClass: "border-rose-500",
    bgClass: "from-rose-500/10 to-transparent",
    iconName: "Flame",
    description: "Aggressive / Speculative Alpha. Tactical momentum targeting volatile breakouts, small-caps, and rapid market rotations.",
    sampleTickers: ["MSTR", "TSLA", "PLTR", "COIN", "RIVN", "MARA"]
  }
};

// ==============================================================================
// BACKEND ENDPOINTS
// ==============================================================================

export const SUB_ACCOUNTS_PATH = () => `${getBackendApiUrl()}/sub-accounts`;
export const TRANSACTIONS_PATH = () => `${getBackendApiUrl()}/transactions?limit=100`;
const subAccountPath = (id: string) => `${SUB_ACCOUNTS_PATH()}/${encodeURIComponent(id)}`;
/** GET: sub-account with holdings + metrics. One shared path so the poller dedupes it across widgets. */
export const subAccountDetailsPath = (id: string) => subAccountPath(id);
/** GET: day-by-day realized PnL / volume. */
export const dailyPnlPath = (id: string) => `${subAccountPath(id)}/daily-pnl`;

/** Render-safe placeholder used only while the real sub-account list is loading (all zeros, no id). */
export const EMPTY_SUB_ACCOUNT: SubAccount = {
  id: "",
  name: "No sub-account",
  riskLevel: 2,
  strategyName: "",
  allocatedCapital: 0,
  currentValue: 0,
  cashBalance: 0,
  investedAmount: 0,
  pnl: 0,
  pnlPercentage: 0,
  status: "active",
  createdAt: "",
  holdingsCount: 0,
};

const ACTIVE_SUB_ACCOUNT_KEY = "gotti_active_sub_account";

/** UI preference only (which sub-account the dashboard shows); never money. */
export function getStoredActiveSubAccountId(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(ACTIVE_SUB_ACCOUNT_KEY) || "";
}

export function storeActiveSubAccountId(id: string): void {
  if (typeof window === "undefined") return;
  if (id) window.localStorage.setItem(ACTIVE_SUB_ACCOUNT_KEY, id);
  else window.localStorage.removeItem(ACTIVE_SUB_ACCOUNT_KEY);
}

/** Sort strictly L1 to L3 and make sure display names follow the current strategy names. */
export function normalizeSubAccounts(accounts: SubAccount[] | undefined | null): SubAccount[] {
  if (!Array.isArray(accounts)) return [];
  return accounts
    .map((acc) => {
      const strategy = ETF_STRATEGIES[acc.riskLevel];
      const strategyName = strategy ? strategy.strategyName : acc.strategyName || "Unknown Strategy";
      const name = !acc.name || acc.name.startsWith("Level ") ? `Level ${acc.riskLevel}: ${strategyName}` : acc.name;
      return { ...acc, strategyName, name };
    })
    .sort((a, b) => a.riskLevel - b.riskLevel);
}

/** POST /api/sub-accounts (Rule 1 — max one per risk level — is enforced by the backend). */
export async function createSubAccountApi(
  riskLevel: RiskLevel,
  allocatedCapital: number,
  customName?: string
): Promise<SubAccount> {
  return apiFetch<SubAccount>(SUB_ACCOUNTS_PATH(), {
    method: "POST",
    body: JSON.stringify({ riskLevel, allocatedCapital, customName }),
  });
}

/** DELETE /api/sub-accounts/{id} — liquidates the sub-account on the backend. */
export async function deleteSubAccountApi(id: string): Promise<void> {
  await apiFetch(subAccountPath(id), { method: "DELETE" });
}

/** PUT /api/sub-accounts/{id}/strategy */
export async function updateSubAccountStrategyApi(id: string, newRiskLevel: RiskLevel): Promise<SubAccount> {
  return apiFetch<SubAccount>(`${subAccountPath(id)}/strategy`, {
    method: "PUT",
    body: JSON.stringify({ newRiskLevel }),
  });
}

/** POST /api/sub-accounts/{id}/deposit */
export async function fundSubAccountApi(
  subAccountId: string,
  amount: number,
  paymentMethod: string
): Promise<SubAccount> {
  return apiFetch<SubAccount>(`${subAccountPath(subAccountId)}/deposit`, {
    method: "POST",
    body: JSON.stringify({ amount, paymentMethod }),
  });
}

/** POST /api/sub-accounts/{id}/withdraw */
export async function withdrawFromSubAccountApi(
  subAccountId: string,
  amount: number,
  destination: string
): Promise<SubAccount> {
  return apiFetch<SubAccount>(`${subAccountPath(subAccountId)}/withdraw`, {
    method: "POST",
    body: JSON.stringify({ amount, destination }),
  });
}

/** POST /api/sub-accounts/transfer */
export async function transferCashBetweenSubAccountsApi(
  fromSubAccountId: string,
  toSubAccountId: string,
  amount: number
): Promise<{ fromAccount: SubAccount; toAccount: SubAccount }> {
  return apiFetch<{ fromAccount: SubAccount; toAccount: SubAccount }>(`${SUB_ACCOUNTS_PATH()}/transfer`, {
    method: "POST",
    body: JSON.stringify({ fromSubAccountId, toSubAccountId, amount }),
  });
}

/** PUT /api/user/profile — the backend picks the user from the bearer token. */
export async function updateUserProfileApi(
  updates: Partial<Pick<UserProfile, "email" | "riskLevel" | "riskScore" | "activeSubAccountId">>
): Promise<UserProfile> {
  const user = await apiFetch<UserProfile>(`${getBackendApiUrl()}/user/profile`, {
    method: "PUT",
    body: JSON.stringify(updates),
  });
  updateSessionUser(user);
  return user;
}
