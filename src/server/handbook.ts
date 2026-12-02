import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";

/**
 * Protected handbook page delivery. Pages are pre-rendered WebP files in
 * private/handbooks/<slug>/NNN.webp (see scripts/render-handbooks.py), bundled into the
 * server build via Nitro serverAssets - never into public/. The source PDFs are not in the repo.
 */

export const HANDBOOK_SLUGS = ["primary", "toddler"] as const;

const COOKIE = "nido_hb";
const SESSION_TTL_S = 60 * 60;
// Random per process unless configured. Set HANDBOOK_TOKEN_SECRET when running multiple instances.
const SECRET = process.env.HANDBOOK_TOKEN_SECRET || randomBytes(32).toString("hex");

const SECURITY_HEADERS = {
  "cache-control": "private, no-store, max-age=0",
  "x-robots-tag": "noindex, noarchive, nosnippet",
  "x-content-type-options": "nosniff",
  "cross-origin-resource-policy": "same-origin",
};

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...SECURITY_HEADERS, "content-type": "application/json", ...extra },
  });

// ponytail: in-memory per-process limiter; use a shared store if scaled to many instances
const hits = new Map<string, number[]>();
function limited(key: string, max: number, windowMs = 10 * 60_000): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000)
    for (const [k, v] of hits) if (now - v[v.length - 1] > windowMs) hits.delete(k);
  return recent.length > max;
}

const clientIp = (r: Request) =>
  r.headers.get("x-forwarded-for")?.split(",")[0].trim() || r.headers.get("x-real-ip") || "unknown";

function sameOrigin(r: Request): boolean {
  const site = r.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const from = r.headers.get("origin") ?? r.headers.get("referer");
  if (!from) return false;
  try {
    const host = new URL(from).host;
    return [r.headers.get("host"), r.headers.get("x-forwarded-host"), new URL(r.url).host].includes(
      host,
    );
  } catch {
    return false;
  }
}

const sign = (payload: string, ua: string) =>
  createHmac("sha256", SECRET).update(`${payload}.${ua}`).digest("base64url");

function hasValidSession(r: Request): boolean {
  const raw = r.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))?.[1];
  const [exp, nonce, sig] = raw?.split(".") ?? [];
  if (!exp || !nonce || !sig || Number(exp) < Date.now() / 1000) return false;
  const want = Buffer.from(sign(`${exp}.${nonce}`, r.headers.get("user-agent") ?? ""));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

// Dev reads private/handbooks from disk. Production reads the Nitro server assets bundled by
// vite.config.ts (nitro/storage can't be loaded by the dev server, so it's imported lazily).
async function store() {
  if (import.meta.env.DEV) {
    const dir = (slug: string) => `${process.cwd()}/private/handbooks/${slug}`;
    return {
      getKeys: (slug: string) => readdir(dir(slug)),
      getItemRaw: (key: string) => readFile(`${process.cwd()}/private/handbooks/${key}`),
    };
  }
  const { useStorage } = await import("nitro/storage");
  // eslint-disable-next-line react-hooks/rules-of-hooks -- Nitro's useStorage is not a React hook
  return useStorage("assets:handbooks");
}
const pageCounts = new Map<string, number>();

async function pageCount(slug: string): Promise<number> {
  let n = pageCounts.get(slug);
  if (n === undefined) {
    n = (await (await store()).getKeys(slug)).filter((k) => k.endsWith(".webp")).length;
    pageCounts.set(slug, n);
  }
  return n;
}

const isSlug = (s: string) => (HANDBOOK_SLUGS as readonly string[]).includes(s);

/** POST: issues a short-lived signed httpOnly cookie and returns the page count. */
export async function handbookSession(request: Request, slug: string): Promise<Response> {
  if (!isSlug(slug)) return json({ error: "Not found" }, 404);
  if (!sameOrigin(request)) return json({ error: "Forbidden" }, 403);
  if (limited(`s:${clientIp(request)}`, 30)) return json({ error: "Too many requests" }, 429);

  const payload = `${Math.floor(Date.now() / 1000) + SESSION_TTL_S}.${randomBytes(12).toString("base64url")}`;
  const token = `${payload}.${sign(payload, request.headers.get("user-agent") ?? "")}`;
  const secure =
    new URL(request.url).protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";
  return json({ pages: await pageCount(slug) }, 200, {
    "set-cookie": `${COOKIE}=${token}; Path=/api/handbook; Max-Age=${SESSION_TTL_S}; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`,
  });
}

/** GET: returns one rendered page. Needs a valid session cookie and a same-origin fetch. */
export async function handbookPage(
  request: Request,
  slug: string,
  page: string,
): Promise<Response> {
  const n = Number(page);
  if (!isSlug(slug) || !Number.isInteger(n) || n < 1 || n > (await pageCount(slug))) {
    return json({ error: "Not found" }, 404);
  }
  const dest = request.headers.get("sec-fetch-dest");
  if (
    !sameOrigin(request) ||
    dest === "document" ||
    dest === "iframe" ||
    !hasValidSession(request)
  ) {
    return json({ error: "Forbidden" }, 403);
  }
  if (limited(`p:${clientIp(request)}`, 300)) return json({ error: "Too many requests" }, 429);

  const data = await (await store()).getItemRaw(`${slug}/${String(n).padStart(3, "0")}.webp`);
  if (!data) return json({ error: "Not found" }, 404);
  return new Response(data as BodyInit, {
    headers: {
      ...SECURITY_HEADERS,
      "content-type": "image/webp",
      "content-disposition": "inline",
    },
  });
}
