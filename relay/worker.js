// Sync relay for the DSA Pattern Sheet (Cloudflare Worker).
// GET /<leetcode-username>  →  { user, total, recent: [{ slug, at }] }
// LeetCode does not let web pages call it directly, so this asks on the page's behalf and passes the public answer back.

// Sites allowed to use this relay. Add more as a comma-separated ALLOWED_ORIGINS variable in the Worker's settings.
const ALLOWED = ["https://priynshuchouhn.github.io"];
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;   // for testing the page on your own machine
const KEEP = 300;                                              // seconds an answer is reused before asking LeetCode again

const QUERY = `query ($u: String!) {
  matchedUser(username: $u) { submitStatsGlobal { acSubmissionNum { difficulty count } } }
  recentAcSubmissionList(username: $u, limit: 20) { titleSlug timestamp }
}`;
const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });

async function ask(user) {
  const r = await fetch("https://leetcode.com/graphql", {
    method: "POST",
    headers: { "content-type": "application/json", referer: "https://leetcode.com/", "user-agent": "Mozilla/5.0 (compatible; dsa-sheet-sync)" },
    body: JSON.stringify({ query: QUERY, variables: { u: user } }),
  });
  if (!r.ok) return json({ error: "upstream", status: r.status }, 502);
  const j = await r.json().catch(() => null);
  if (!j || !j.data) return json({ error: "upstream" }, 502);
  if (!j.data.matchedUser) return json({ error: "nouser" }, 404, { "cache-control": `public, max-age=${KEEP}` });
  const all = (j.data.matchedUser.submitStatsGlobal?.acSubmissionNum || []).find(x => x.difficulty === "All");
  return json({
    user,
    total: all ? all.count : null,
    recent: (j.data.recentAcSubmissionList || []).map(s => ({ slug: s.titleSlug, at: Number(s.timestamp) * 1000 })),
  }, 200, { "cache-control": `public, max-age=${KEEP}` });
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") || "";
    const allowed = [...ALLOWED, ...String(env?.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean)];
    const ok = !origin || allowed.includes(origin) || LOCAL.test(origin);
    const cors = { "access-control-allow-origin": ok && origin ? origin : allowed[0], vary: "Origin" };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "GET", "access-control-max-age": "86400" } });
    if (request.method !== "GET") return json({ error: "method" }, 405, cors);
    if (!ok) return json({ error: "origin" }, 403, cors);

    const url = new URL(request.url);
    let user = ""; try { user = decodeURIComponent(url.pathname.slice(1)); } catch {}
    if (!/^[\w.\-]{1,40}$/.test(user)) return json({ error: "username" }, 400, cors);

    // one stored answer per username, shared by every visitor, so LeetCode is asked at most once every few minutes per user
    const cache = globalThis.caches?.default, cacheKey = new Request(`${url.origin}/${user.toLowerCase()}`);
    let res = cache && await cache.match(cacheKey);
    if (!res) {
      try { res = await ask(user); } catch { res = json({ error: "upstream" }, 502); }
      if (cache && res.headers.has("cache-control")) ctx?.waitUntil(cache.put(cacheKey, res.clone()));
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  },
};
