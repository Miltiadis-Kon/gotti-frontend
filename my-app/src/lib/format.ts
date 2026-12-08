const USD_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * The single money formatter for the app: always 2 decimals, thousands separators,
 * a leading minus for negatives, and "$0.00" for missing / non-numeric input (never "NaN").
 */
export function formatUSD(value: unknown): string {
  const n = typeof value === "string" ? Number(value) : value;
  return USD_FORMATTER.format(typeof n === "number" && Number.isFinite(n) ? n : 0);
}

/** Parse a user-typed money amount ("1,250.50", "$300") into a number, or NaN. */
export function parseAmount(input: string): number {
  const cleaned = input.replace(/[^0-9.]/g, "");
  return cleaned ? Number(cleaned) : NaN;
}
