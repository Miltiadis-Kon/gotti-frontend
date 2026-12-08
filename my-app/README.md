# Gotti dashboard (Next.js 14)

## Run locally

```bash
npm ci
npm run dev        # http://localhost:3000, proxies to localhost:10000 / :8000 / :8080
```

Override the upstreams with `INTERNAL_BACKEND_URL`, `INTERNAL_VISUALIZE_URL` and
`INTERNAL_STOCK_ALCHEMIST_URL` (environment or `E:\repos\.env`).

## Checks

```bash
npx tsc --noEmit
npm run lint
npm run build
```

## Production / Docker

`Dockerfile` is multi-stage: `npm ci` -> `npm run build` -> `npm start` (`next start`, port 3000,
non-root). Nothing environment-specific is baked into the build; the proxy reads the
`INTERNAL_*` variables when each request arrives. `.env*` files are excluded from the image.

## Layout

- `src/app/` — routes: `/` (dashboard), `/login`, `/signup`, `/sub-accounts`, `/orders`, and the
  `api/proxy/[service]/[...path]` route handler.
- `src/components/providers/gotti-data-provider.tsx` — session + the single polling registry
  (`usePolledApi`); polls only while logged in and stops on logout.
- `src/lib/auth.ts` — session storage, `apiFetch` (bearer token, backend `detail` errors, 401 handling).
- `src/lib/user-store-service.ts` — sub-account / ledger / profile API calls.
- `src/lib/stock-evaluation-service.ts` — Stock Alchemist evaluation mapping (snake_case -> UI types).
- `src/lib/format.ts` — `formatUSD`, the single money formatter.
