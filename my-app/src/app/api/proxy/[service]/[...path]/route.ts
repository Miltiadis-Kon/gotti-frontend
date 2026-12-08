import { NextRequest, NextResponse } from "next/server";
import { getInternalServiceUrl, ProxiedService } from "@/lib/api-config";

/**
 * Runtime reverse proxy: /api/proxy/<service>/<path...>?<query>
 *   -> <INTERNAL_*_URL>/<path...>?<query>
 *
 * Forwards method, body, query string and the Authorization header. The internal URLs are
 * read from process.env on every request (see getInternalServiceUrl), never baked at build time.
 */

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Rule = { methods: string[]; prefix: string };

// Only the upstream routes the UI actually needs are reachable through the proxy.
const ALLOWED: Record<ProxiedService, Rule[]> = {
  backend: [{ methods: ["GET", "POST", "PUT", "PATCH", "DELETE"], prefix: "api/" }],
  visualize: [
    { methods: ["GET"], prefix: "api/" },
    { methods: ["GET"], prefix: "chart/" },
    { methods: ["GET"], prefix: "health" },
    { methods: ["POST"], prefix: "api/risk-calculator" },
  ],
  alchemist: [
    { methods: ["GET"], prefix: "v2/api/evaluate/" },
    { methods: ["GET"], prefix: "v2/api/quarters/" },
    { methods: ["GET"], prefix: "v2/api/peers/" },
    { methods: ["GET"], prefix: "v2/api/news/" },
    { methods: ["GET"], prefix: "v2/api/chart/" },
    { methods: ["POST"], prefix: "v2/api/news/analyze-all/" },
  ],
};

// Admin / internal backend routes need the service token and must never be reachable from a browser.
const BLOCKED_PREFIXES: Record<ProxiedService, string[]> = {
  backend: ["api/admin", "admin"],
  visualize: [],
  alchemist: [],
};

// Paid (Gemini) alchemist endpoints: only for a logged-in user; the proxy adds the service key.
const SERVICE_KEY_PREFIXES = ["v2/api/news/analyze-all/"];

const FORWARD_REQUEST_HEADERS = ["authorization", "content-type", "accept"];
const FORWARD_RESPONSE_HEADERS = ["content-type", "cache-control", "content-disposition"];

function isService(value: string): value is ProxiedService {
  return value === "backend" || value === "visualize" || value === "alchemist";
}

function errorResponse(status: number, detail: string) {
  return NextResponse.json({ detail }, { status });
}

/** Ask the backend whether the bearer token belongs to a logged-in user. */
async function checkUser(authorization: string | null): Promise<"ok" | "unauthorized" | "unavailable"> {
  if (!authorization || !/^Bearer\s+\S+/i.test(authorization)) return "unauthorized";
  try {
    const res = await fetch(`${getInternalServiceUrl("backend")}/api/user/profile`, {
      headers: { authorization },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return "ok";
    return res.status === 401 || res.status === 403 ? "unauthorized" : "unavailable";
  } catch {
    return "unavailable";
  }
}

async function proxy(req: NextRequest, { params }: { params: { service: string; path: string[] } }) {
  const { service } = params;
  if (!isService(service)) return errorResponse(404, "Unknown service");

  const segments = params.path || [];
  if (segments.some((s) => s === "" || s === "." || s === ".." || s.includes("/") || s.includes("\\"))) {
    return errorResponse(400, "Invalid path");
  }
  const path = segments.join("/");
  const method = req.method.toUpperCase();

  if (BLOCKED_PREFIXES[service].some((p) => path === p || path.startsWith(`${p}/`))) {
    return errorResponse(403, "Not available through the web proxy");
  }
  if (!ALLOWED[service].some((r) => r.methods.includes(method) && path.startsWith(r.prefix))) {
    return errorResponse(404, "Route not available through the web proxy");
  }

  const headers = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }

  if (service === "alchemist" && SERVICE_KEY_PREFIXES.some((p) => path.startsWith(p))) {
    const user = await checkUser(req.headers.get("authorization"));
    if (user === "unauthorized") return errorResponse(401, "Sign in to run AI analysis");
    if (user === "unavailable") return errorResponse(503, "Cannot verify your session right now (backend unavailable)");
    const serviceToken = process.env.INTERNAL_SERVICE_TOKEN;
    if (!serviceToken) return errorResponse(503, "AI analysis is not configured (INTERNAL_SERVICE_TOKEN missing)");
    headers.set("X-API-Key", serviceToken);
  }

  const search = req.nextUrl.search;
  const upstreamUrl = `${getInternalServiceUrl(service)}/${segments.map(encodeURIComponent).join("/")}${search}`;
  const body = method === "GET" || method === "HEAD" ? undefined : await req.arrayBuffer();

  let upstream: Response;
  try {
    upstream = await fetch(upstreamUrl, {
      method,
      headers,
      body: body && body.byteLength > 0 ? body : undefined,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(180_000),
    });
  } catch {
    return errorResponse(502, `The ${service} service is unreachable`);
  }

  const responseHeaders = new Headers();
  for (const name of FORWARD_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  const nullBodyStatus = [204, 205, 304].includes(upstream.status);
  return new NextResponse(nullBodyStatus ? null : upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
