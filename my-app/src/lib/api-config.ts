/**
 * API endpoint configuration.
 *
 * The browser never talks to the microservice ports (10000 / 8000 / 8080) directly.
 * Every call goes to this Next.js app's own origin under /api/proxy/<service>/...,
 * and the route handler in src/app/api/proxy/[service]/[...path]/route.ts forwards
 * it server-side to the internal URL read from the environment at request time.
 */

export type ProxiedService = "backend" | "visualize" | "alchemist";

export const PROXY_PREFIX = "/api/proxy";

/** Gotti Backend core API (FastAPI, internal :10000). */
export function getBackendApiUrl(): string {
  return `${PROXY_PREFIX}/backend/api`;
}

/** Gotti Visualize chart API (internal :8000). */
export function getVisualizeApiUrl(): string {
  return `${PROXY_PREFIX}/visualize/api`;
}

/** Stock Alchemist (internal :8080). Its institutional API lives under /v2/api. */
export function getStockAlchemistUrl(): string {
  return `${PROXY_PREFIX}/alchemist`;
}

/**
 * SERVER-SIDE ONLY: internal base URL of a service, read from process.env on every call
 * so the same built image works in Docker (compose sets INTERNAL_*) and in `npm run dev`.
 */
export function getInternalServiceUrl(service: ProxiedService): string {
  const fromEnv =
    service === "backend"
      ? process.env.INTERNAL_BACKEND_URL
      : service === "visualize"
        ? process.env.INTERNAL_VISUALIZE_URL
        : process.env.INTERNAL_STOCK_ALCHEMIST_URL;
  const fallback =
    service === "backend"
      ? "http://localhost:10000"
      : service === "visualize"
        ? "http://localhost:8000"
        : "http://localhost:8080";
  return (fromEnv || fallback).replace(/\/+$/, "");
}
