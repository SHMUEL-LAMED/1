// גשר בין אתר התמונות (https://shmuel-lamed.github.io/1/) ל-Worker של הגלריה, כי נטפרי חוסם workers.dev
// (כמו הגשר chat-netfree של אתר הצ'אט). עובר כאן רק קובץ מדיה במצב טקסט (b64=1): ה-Worker כבר
// מחזיר JSON עם base64 מעורבל, והגשר מעביר אותו כמו שהוא. לא נשמר כאן כלום.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const TARGETS: Record<string, string> = {
  production: "https://simchas-gallery-api.0534169095.workers.dev",
  staging: "https://simchas-gallery-api-staging.0534169095.workers.dev",
};
const ORIGINS = new Set(["https://shmuel-lamed.github.io"]);
const FN = "/gallery-media";

const cors = (origin: string | null) => ({
  "access-control-allow-origin": origin && ORIGINS.has(origin) ? origin : "https://shmuel-lamed.github.io",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "authorization",
  "access-control-max-age": "86400",
  "vary": "Origin",
});
const json = (origin: string | null, d: unknown, status: number) =>
  new Response(JSON.stringify(d), { status, headers: { ...cors(origin), "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== "GET") return json(origin, { error: "שיטה לא מורשית" }, 405);
  const u = new URL(req.url);
  const i = u.pathname.indexOf(FN);
  const rest = i >= 0 ? u.pathname.slice(i + FN.length) : u.pathname;
  // חלק של סרטון מיוצר הסרטונים: ה-Worker כבר מחזיר אותו כ-JSON עם base64.
  const videoPart = /^\/video\/jobs\/[A-Za-z0-9_-]{1,80}\/part\/\d{1,5}$/.test(rest);
  const mediaText = /^\/media\/(?:approved|variants|pending|chat)\/[^?#]+$/.test(rest) && u.searchParams.get("b64") === "1";
  if (!videoPart && !mediaText) {
    return json(origin, { error: "לא נמצא" }, 404);
  }
  const base = TARGETS[u.searchParams.get("env") || "production"];
  if (!base) return json(origin, { error: "סביבה לא מוכרת" }, 400);
  const target = new URL(base + rest);
  if (mediaText) target.searchParams.set("b64", "1");
  const attempt = u.searchParams.get("a");
  if (videoPart && attempt && /^\d{1,3}$/.test(attempt)) target.searchParams.set("a", attempt);
  const range = u.searchParams.get("range");
  if (mediaText && range) target.searchParams.set("range", range);
  const headers: Record<string, string> = { origin: "https://shmuel-lamed.github.io" };
  const auth = req.headers.get("authorization");
  if (auth) headers.authorization = auth;
  let r: Response;
  try { r = await fetch(target, { headers }); } catch { return json(origin, { error: "אין חיבור לשרת" }, 502); }
  const type = r.headers.get("content-type") || "";
  // רק תשובת טקסט עוברת: קובץ תמונה לעולם לא יוצא מהגשר.
  if (!type.includes("json")) return json(origin, { error: "תשובה לא צפויה" }, 502);
  return new Response(r.body, {
    status: r.status,
    headers: { ...cors(origin), "content-type": type, "cache-control": r.headers.get("cache-control") || "no-store", "x-content-type-options": "nosniff" },
  });
});
