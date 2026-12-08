# Gotti Frontend

Next.js 14 (App Router) dashboard for the Gotti trading ecosystem: login / sign-up with risk
assessment, segregated ETF sub-accounts (deposit, withdraw, transfer, create, delete, change
strategy), live orders, and the Stock Alchemist institutional stock evaluation.

The app lives in [`my-app/`](my-app/README.md); the root `package.json` only forwards
`npm run dev|build|start|lint` to it.

## How it talks to the services

The browser only ever calls this app's own origin. Requests to `/api/proxy/<service>/...` are
forwarded server-side by `my-app/src/app/api/proxy/[service]/[...path]/route.ts`:

| Service     | Proxy prefix                | Upstream (env var read at request time)              |
|-------------|-----------------------------|------------------------------------------------------|
| `backend`   | `/api/proxy/backend/api/*`  | `INTERNAL_BACKEND_URL` (default `http://localhost:10000`) |
| `visualize` | `/api/proxy/visualize/...`  | `INTERNAL_VISUALIZE_URL` (default `http://localhost:8000`) |
| `alchemist` | `/api/proxy/alchemist/v2/api/...` | `INTERNAL_STOCK_ALCHEMIST_URL` (default `http://localhost:8080`) |

Only an allow-list of routes is proxied (no `/api/admin`, no visualize `/db-data`). The proxy
forwards method, body, query string and the `Authorization` header.

Auth: `POST /api/auth/register|login` returns `{access_token, user}`; the token is kept in
`localStorage` and sent as `Authorization: Bearer <token>` on every backend call. A 401 logs the
user out and redirects to `/login`. All balances come from the backend; the UI never changes
money locally.

## Configuration

There is no per-repo env file. Config lives in `E:\repos\.env` (key names in
`E:\repos\.env.example`). In Docker, the root `docker-compose.yml` sets the `INTERNAL_*` URLs
(and must pass `INTERNAL_SERVICE_TOKEN`, used only for the logged-in "Analyze with AI" news
action). On the host, `my-app/load-gotti-env.mjs` reads just those `INTERNAL_*` keys from the
shared `.env` (or `GOTTI_ENV_FILE`).

## License

[Apache 2.0](LICENSE)
