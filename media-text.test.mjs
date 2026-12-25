// תמונות כטקסט מעורבל, כמו בצ'אט: מצב b64=1 של ‎/media/ ב-Worker, וה-Service
// Worker (sw.js) שמבקש את החלקים, מחזיר את הבייטים לקדמותם ומגיש תמונה רגילה.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { DatabaseSync } from "node:sqlite";
import worker from "./cloudflare-worker.js";

const ORIGIN = "https://shmuel-lamed.github.io";
const API = "https://simchas-gallery-api.0534169095.workers.dev";
const STEP = 2 * 1024 * 1024;
const maskKey = index => (index * 13 + 91) & 255;

function normalizeBinding(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  return value;
}

class SqliteD1Statement {
  constructor(database, sql) { this.database = database; this.sql = sql; this.bindings = []; }
  bind(...values) { this.bindings = values.map(normalizeBinding); return this; }
  async first() { const row = this.database.prepare(this.sql).get(...this.bindings); return row === undefined ? null : row; }
  async all() { return { success: true, results: this.database.prepare(this.sql).all(...this.bindings) }; }
  async run() {
    const statement = this.database.prepare(this.sql);
    if (/RETURNING/i.test(this.sql)) statement.get(...this.bindings);
    else statement.run(...this.bindings);
    return { success: true };
  }
}

class SqliteD1 {
  constructor() { this.database = new DatabaseSync(":memory:"); }
  prepare(sql) { return new SqliteD1Statement(this.database, sql); }
  async batch(statements) {
    const results = [];
    for (const statement of statements) results.push(await statement.run());
    return results;
  }
}

// R2 מדומה עם תמיכה ב-range, כמו R2 האמיתי.
class MockR2 {
  constructor() { this.objects = new Map(); }
  put(key, bytes, contentType) { this.objects.set(key, { key, bytes, contentType }); }
  wrap(stored, range) {
    const bytes = range ? stored.bytes.subarray(range.offset, range.offset + range.length) : stored.bytes;
    return {
      key: stored.key,
      size: stored.bytes.length,
      httpEtag: `"${stored.key}"`,
      httpMetadata: { contentType: stored.contentType },
      customMetadata: {},
      body: bytes,
      writeHttpMetadata(headers) { headers.set("Content-Type", stored.contentType); }
    };
  }
  async get(key, options = {}) { const stored = this.objects.get(key); return stored ? this.wrap(stored, options.range) : null; }
  async head(key) { const stored = this.objects.get(key); return stored ? this.wrap(stored) : null; }
}

const bucket = new MockR2();
const environment = { GALLERY_DB: new SqliteD1(), GALLERY_BUCKET: bucket };

function sampleBytes(length) {
  const bytes = new Uint8Array(length);
  for (let index = 0; index < length; index += 1) bytes[index] = (index * 7 + 3) & 255;
  return bytes;
}

const call = (path, headers = {}) => worker.fetch(new Request(`${API}${path}`, { headers: { Origin: ORIGIN, ...headers } }), environment);

test("Worker: ‎?b64=1 מחזיר JSON מעורבל ולא את התמונה עצמה", async () => {
  const bytes = sampleBytes(5000);
  bucket.put("approved/a/photo.jpg", bytes, "image/jpeg");
  const response = await call("/media/approved/a/photo.jpg?b64=1&range=bytes%3D0-");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /^application\/json/);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=3600, s-maxage=86400");
  const part = await response.json();
  assert.equal(part.x, 1);
  assert.equal(part.start, 0);
  assert.equal(part.size, 5000);
  assert.equal(part.total, 5000);
  assert.equal(part.type, "image/jpeg");
  const raw = Uint8Array.from(Buffer.from(part.data, "base64"));
  assert.notDeepEqual(raw, bytes, "הבייטים יוצאים מעורבלים");
  assert.deepEqual(raw.map((value, index) => value ^ maskKey(index)), bytes);
});

test("Worker: חלק באמצע הקובץ, לכל היותר 2MB, ו-416 מעבר לסוף", async () => {
  const bytes = sampleBytes(STEP + 1000);
  bucket.put("approved/b/medium.webp", bytes, "image/webp");
  const second = await (await call(`/media/approved/b/medium.webp?b64=1&range=${encodeURIComponent(`bytes=${STEP}-${STEP * 2 - 1}`)}`)).json();
  assert.equal(second.start, STEP);
  assert.equal(second.size, 1000);
  assert.equal(second.total, STEP + 1000);
  const raw = Uint8Array.from(Buffer.from(second.data, "base64"));
  assert.deepEqual(raw.map((value, index) => value ^ maskKey(STEP + index)), bytes.subarray(STEP));

  const huge = await (await call("/media/approved/b/medium.webp?b64=1&range=bytes%3D0-99999999")).json();
  assert.equal(huge.size, STEP, "חלק אחד אינו גדול מ-2MB");

  const past = await call(`/media/approved/b/medium.webp?b64=1&range=${encodeURIComponent(`bytes=${STEP * 5}-`)}`);
  assert.equal(past.status, 416);
});

test("Worker: מצב הטקסט שומר על ההרשאות — פריט ממתין דורש התחברות", async () => {
  bucket.put("pending/owner/x.jpg", sampleBytes(10), "image/jpeg");
  const response = await call("/media/pending/owner/x.jpg?b64=1&range=bytes%3D0-");
  assert.equal(response.status, 401);
});

test("Worker: בלי b64 ההגשה הרגילה לא השתנתה", async () => {
  bucket.put("approved/c/plain.png", sampleBytes(300), "image/png");
  const response = await call("/media/approved/c/plain.png");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "image/png");
  assert.equal((await response.arrayBuffer()).byteLength, 300);
});

// ---------------------------------------------------------------------------
// sw.js בתוך vm, עם fetch שמדמה את ה-Worker.
// ---------------------------------------------------------------------------
function loadServiceWorker(serverFetch, caches = { open: async () => ({ match: async () => undefined, put: async () => {} }), match: async () => undefined, keys: async () => [] }) {
  const listeners = {};
  const requests = [];
  const context = {
    self: { location: { origin: ORIGIN }, addEventListener: (type, handler) => { listeners[type] = handler; } },
    fetch: async (input, init) => { const href = typeof input === "string" ? input : input.url; requests.push({ href, init }); return serverFetch(href, init, input); },
    caches,
    URL, Request, Response, Headers, Blob, AbortController, Uint8Array, Promise, setTimeout, clearTimeout, atob, btoa, console
  };
  context.self.addEventListener = (type, handler) => { listeners[type] = handler; };
  vm.createContext(context);
  vm.runInContext(`${fs.readFileSync(new URL("./sw.js", import.meta.url), "utf8")}\nthis.__MediaTextUnsupported = MediaTextUnsupported;`, context);
  return { listeners, requests };
}

function dispatch(listeners, request) {
  let responded = null;
  listeners.fetch({ request, respondWith: promise => { responded = Promise.resolve(promise); } });
  return responded;
}

function imageRequest(url, headers = {}) {
  const request = new Request(url, { headers });
  Object.defineProperty(request, "destination", { value: "image" });
  return request;
}

// ה-Worker האמיתי מאחורי ה-fetch של ה-Service Worker.
// הבקשות יוצאות לגשר ב-Supabase, שמעביר אותן ל-Worker כמו שהן.
const BRIDGE = "https://ydcfafijktzasrkkxyux.supabase.co/functions/v1/gallery-media";
const realServer = async href => {
  assert.ok(href.startsWith(BRIDGE), "החלקים יורדים דרך הגשר ולא מ-workers.dev");
  const target = new URL(API + href.slice(BRIDGE.length).split("?")[0]);
  target.search = new URL(href).search;
  return worker.fetch(new Request(target, { headers: { Origin: ORIGIN } }), environment);
};

test("Service Worker: תמונה של ה-Worker יורדת כטקסט ומוגשת כתמונה שלמה", async () => {
  const bytes = sampleBytes(STEP * 2 + 12345);
  bucket.put("approved/d/big.jpg", bytes, "image/jpeg");
  const { listeners, requests } = loadServiceWorker(realServer);
  const responded = dispatch(listeners, imageRequest(`${API}/media/approved/d/big.jpg`));
  assert.ok(responded, "הבקשה נתפסת");
  const response = await responded;
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "image/jpeg");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
  assert.equal(requests.length, 3, "שלושה חלקים");
  for (const { href } of requests) assert.match(href, /[?&]b64=1&range=bytes%3D\d+-\d+$/);
});

test("Service Worker: גרסת העריכה (‎?v=) מגיעה לכתובת החלק, כדי שתצוגה ערוכה לא תוגש מהמטמון הישן", async () => {
  bucket.put("approved/v/edited.webp", sampleBytes(50), "image/webp");
  const { listeners, requests } = loadServiceWorker(realServer);
  for (const query of ["", "?v=rev1", "?v=rev2"]) {
    const response = await dispatch(listeners, imageRequest(`${API}/media/approved/v/edited.webp${query}`));
    assert.equal(response.status, 200);
  }
  assert.deepEqual(requests.map(({ href }) => new URL(href).searchParams.get("v")), [null, "rev1", "rev2"]);
  assert.equal(new Set(requests.map(({ href }) => href)).size, 3, "כל גרסה היא כתובת אחרת");
});

test("Service Worker: בקשת Range של נגן הווידאו מקבלת 206 מחלק אחד", async () => {
  const bytes = sampleBytes(STEP * 3);
  bucket.put("approved/e/clip.mp4", bytes, "video/mp4");
  const { listeners } = loadServiceWorker(realServer);
  const request = new Request(`${API}/media/approved/e/clip.mp4`, { headers: { Range: `bytes=${STEP}-` } });
  const response = await dispatch(listeners, request);
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("Content-Range"), `bytes ${STEP}-${STEP * 2 - 1}/${STEP * 3}`);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes.subarray(STEP, STEP * 2));
});

test("Service Worker: שרת ישן שלא מכיר את מצב הטקסט — חוזרים להורדה הרגילה", async () => {
  const image = new Uint8Array([1, 2, 3]);
  const { listeners, requests } = loadServiceWorker(async () => new Response(image, { headers: { "Content-Type": "image/png" } }));
  const response = await dispatch(listeners, imageRequest(`${API}/media/approved/f/old.png`));
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), image);
  assert.equal(requests.length, 2);
  assert.doesNotMatch(requests[1].href, /b64=1/);
});

test("Service Worker: תמונה שנכשלה ברשת לא יורדת כקובץ תמונה", async () => {
  const { listeners, requests } = loadServiceWorker(async () => new Response("bad", { status: 404 }));
  const response = await dispatch(listeners, imageRequest(`${API}/media/approved/g/missing.png`));
  assert.equal(response.type, "error");
  assert.ok(requests.every(({ href }) => /b64=1/.test(href)));
});

test("Service Worker: כותרת ההתחברות עוברת לחלקים, ונתיבים שאינם קובץ לא נתפסים", async () => {
  const { listeners, requests } = loadServiceWorker(async () => Response.json({ data: "", x: 1, start: 0, size: 0, total: 0, type: "image/png" }));
  await dispatch(listeners, imageRequest(`${API}/media/pending/u/p.png`, { Authorization: "Bearer abc" }));
  assert.equal(requests[0].init.headers.Authorization, "Bearer abc");

  assert.equal(dispatch(listeners, new Request(`${API}/media/variants/stats`)), null);
  assert.equal(dispatch(listeners, new Request(`${API}/media/probe/x`)), null);
  assert.equal(dispatch(listeners, new Request(`${API}/data/images`)), null);
  assert.equal(dispatch(listeners, new Request("https://example.com/media/approved/x.jpg")), null);
});

// ---------------------------------------------------------------------------
// קבצים מגובבים של הבנייה מול קובצי המקור.
// ---------------------------------------------------------------------------
function memoryCaches() {
  const stores = new Map();
  const hrefOf = input => (typeof input === "string" ? input : input.url);
  const open = async name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const entries = stores.get(name);
    return {
      match: async input => entries.get(hrefOf(input))?.clone(),
      put: async (input, response) => { entries.set(hrefOf(input), response); }
    };
  };
  return { open, match: async (input, options) => (await open(options?.cacheName || "")).match(input) };
}

test("Service Worker: קובץ מגובב של הבנייה מהמטמון בלי רשת; קובץ מקור תמיד מאומת", async () => {
  const { listeners, requests } = loadServiceWorker(async () => new Response("code", { headers: { "Content-Type": "text/javascript" } }), memoryCaches());
  for (const [path, expected] of [["/1/assets/app-Csg0vUuX.js", 1], ["/1/gallery.js", 2]]) {
    requests.length = 0;
    await dispatch(listeners, new Request(`${ORIGIN}${path}`));
    await new Promise(resolve => setImmediate(resolve));
    await dispatch(listeners, new Request(`${ORIGIN}${path}`));
    assert.equal(requests.length, expected, path);
  }
});

test("Worker: החלק הראשון של תמונה נקרא ב-R2 בפנייה אחת, וקובץ חסר מחזיר 404", async () => {
  bucket.put("approved/a/once.jpg", sampleBytes(500), "image/jpeg");
  const original = { get: bucket.get, head: bucket.head };
  const calls = [];
  bucket.get = function (...args) { calls.push("get"); return original.get.apply(this, args); };
  bucket.head = function (...args) { calls.push("head"); return original.head.apply(this, args); };
  try {
    const part = await (await call("/media/approved/a/once.jpg?b64=1&range=bytes%3D0-2097151")).json();
    assert.deepEqual(calls, ["get"]);
    assert.equal(part.total, 500);
    assert.equal(part.size, 500);
    assert.equal((await call("/media/approved/a/missing.jpg?b64=1")).status, 404);
  } finally {
    Object.assign(bucket, original);
  }
});

test("Service Worker: ההתקנה אינה מחכה למעטפת, והיא נשמרת כשהדף מבקש", () => {
  const sw = fs.readFileSync(new URL("./sw.js", import.meta.url), "utf8");
  const install = sw.slice(sw.indexOf('addEventListener("install"'), sw.indexOf('addEventListener("activate"'));
  assert.match(install, /skipWaiting\(\)/);
  assert.ok(!/APP_SHELL/.test(install));
  assert.match(sw, /"cache-shell"\) event\.waitUntil\(cacheMissingShell\(\)\)/);
});
