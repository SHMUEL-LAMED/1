// יצירת סרטון בענן: התור ב-Worker, והעיבוד ב-GitHub Actions (video-render.yml).
//
// הצופה שולח את הבקשה (התמונות, האפשרויות ומוזיקה אופציונלית) ויכול לסגור את
// הדף. ה-workflow מושך את הבקשה הבאה, מצייר את הסרטון בדפדפן ללא ממשק (אותו
// קוד בדיוק כמו "צור סרטון" בדפדפן), ממיר ל-MP4 עם ffmpeg ומעלה אותו ל-R2.
// הצופה מוריד את הסרטון מכאן; הסרטון נמחק אוטומטית אחרי VIDEO_JOB_KEEP_MS.
//
// פרטיות: בקשה ותוצר שייכים למי ששלח אותם בלבד (owner_uid). רק תמונות מאושרות
// נכנסות לסרטון — המזהים נבדקים מול האוסף images ביצירה.
import { uploadOriginalToDrive } from "./drive.js";
import { requireUser, signSessionPayload } from "./auth.js";
import { readGalleryDocumentRow, safeImageId } from "./media.js";
import { apiError, constantTimeHexEqual, consumeRateLimit, corsHeaders, json, parseDocumentData } from "./util.js";
import { backgroundActors } from "./background.js";

export const VIDEO_JOBS_COLLECTION = "videoJobs";
export const VIDEO_JOB_MAX_ITEMS = 120;
// הדפדפן מקצר MP3/WAV לאורך הסרטון לפני השליחה; פורמט אחר עד 50MB (הטופס נקרא לזיכרון ה-Worker, שמוגבל ל-128MB).
export const VIDEO_JOB_MAX_MUSIC_BYTES = 50 * 1024 * 1024;
// סרטון מוכן מחכה בפרופיל ("הסרטונים שלי") 30 יום.
export const VIDEO_JOB_KEEP_MS = 30 * 86400000;
export const VIDEO_JOB_STALE_MS = 45 * 60000;
export const VIDEO_JOB_MAX_ACTIVE_PER_USER = 2;
export const VIDEO_JOB_MAX_QUEUE = 30;
const VIDEO_PREFIX = "private/video-jobs/";
const OPTION_KEYS = ["transition", "aspect", "theme", "slideSeconds", "kenBurns", "titleCard", "captions", "logo", "quality", "order", "look", "collage", "beatSync", "bpm", "beatOffset"];

const cleanText = (value, max) => String(value || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

// האפשרויות נבדקות שוב ב-video-maker.js (normalizeVideoOptions) בזמן הציור; כאן רק סינון גס.
export function sanitizeVideoJobOptions(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const options = {};
  for (const key of OPTION_KEYS) {
    const value = source[key];
    if (typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) options[key] = value;
    else if (typeof value === "string") options[key] = value.replace(/[^a-z0-9_-]/gi, "").slice(0, 20);
  }
  return options;
}

// הגדרות הלוגו (brand-mark.js) כפי שהצופה טען אותן: ערכים פשוטים וקצרים בלבד.
export function sanitizeVideoBrand(raw) {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const brand = {};
  for (const [key, value] of Object.entries(source).slice(0, 30)) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(key)) continue;
    if (typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) brand[key] = value;
    else if (typeof value === "string") brand[key] = cleanText(value, 120);
  }
  return brand;
}

export function publicVideoJob(id, job) {
  return {
    id,
    status: job.status,
    title: job.title,
    itemCount: Array.isArray(job.imageIds) ? job.imageIds.length : 0,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    finishedAt: job.finishedAt || 0,
    expiresAt: job.status === "done" ? (job.finishedAt || job.updatedAt) + VIDEO_JOB_KEEP_MS : 0,
    progress: Math.max(0, Math.min(1, Number(job.progress) || 0)),
    size: Number(job.size) || 0,
    error: job.status === "failed" ? cleanText(job.error, 200) : ""
  };
}

function newJobId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `vj_${[...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("")}`;
}

function safeJobId(value) {
  const id = String(value || "");
  if (!/^vj_[0-9a-f]{24}$/.test(id)) throw apiError("הסרטון המבוקש אינו קיים.", 404, "video_job_not_found");
  return id;
}

async function readJob(env, id) {
  const row = await readGalleryDocumentRow(env, VIDEO_JOBS_COLLECTION, id);
  if (!row) return null;
  return { job: parseDocumentData(row), ownerUid: String(row.owner_uid || "") };
}

async function saveJob(env, id, job, ownerUid) {
  const now = Date.now();
  job.updatedAt = now;
  await env.GALLERY_DB.prepare(
    "INSERT INTO gallery_documents (collection_name, document_id, data_json, owner_uid, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(collection_name, document_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at"
  ).bind(VIDEO_JOBS_COLLECTION, id, JSON.stringify(job), ownerUid, job.createdAt || now, now).run();
}

async function deleteJobFiles(env, id) {
  let cursor;
  for (let page = 0; page < 20; page++) {
    const listed = await env.GALLERY_BUCKET.list({ prefix: `${VIDEO_PREFIX}${id}/`, limit: 500, ...(cursor ? { cursor } : {}) });
    const keys = (listed.objects || []).map(object => object.key);
    if (keys.length) await env.GALLERY_BUCKET.delete(keys);
    if (!listed.truncated) break;
    cursor = listed.cursor;
  }
}

async function deleteJob(env, id) {
  await deleteJobFiles(env, id);
  await env.GALLERY_DB.prepare("DELETE FROM gallery_documents WHERE collection_name = ? AND document_id = ?").bind(VIDEO_JOBS_COLLECTION, id).run();
}

async function listJobRows(env, ownerUid = null, limit = 50) {
  const query = ownerUid
    ? env.GALLERY_DB.prepare("SELECT document_id, data_json, owner_uid FROM gallery_documents WHERE collection_name = ? AND owner_uid = ? ORDER BY created_at DESC LIMIT ?").bind(VIDEO_JOBS_COLLECTION, ownerUid, limit)
    : env.GALLERY_DB.prepare("SELECT document_id, data_json, owner_uid FROM gallery_documents WHERE collection_name = ? ORDER BY created_at ASC LIMIT ?").bind(VIDEO_JOBS_COLLECTION, limit);
  const { results } = await query.all();
  return (results || []).map(row => ({ id: row.document_id, ownerUid: String(row.owner_uid || ""), job: parseDocumentData(row) }));
}

async function existingApprovedIds(env, ids) {
  const found = new Set();
  for (let index = 0; index < ids.length; index += 50) {
    const chunk = ids.slice(index, index + 50);
    const { results } = await env.GALLERY_DB.prepare(
      `SELECT document_id FROM gallery_documents WHERE collection_name = 'images' AND document_id IN (${chunk.map(() => "?").join(",")})`
    ).bind(...chunk).all();
    for (const row of results || []) found.add(row.document_id);
  }
  return ids.filter(id => found.has(id));
}

// אם הוגדר אסימון GitHub, ה-workflow מתחיל מיד; אחרת התזמון (כל כמה דקות) אוסף את הבקשה.
async function dispatchRenderWorkflow(env) {
  const token = String(env.GITHUB_VIDEO_DISPATCH_TOKEN || "");
  if (!token) return false;
  try {
    const response = await fetch("https://api.github.com/repos/SHMUEL-LAMED/1/actions/workflows/video-render.yml/dispatches", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "simchas-gallery-worker", "Content-Type": "application/json" },
      body: JSON.stringify({ ref: "main" }),
      signal: AbortSignal.timeout(10000)
    });
    return response.status === 204;
  } catch { return false; }
}

async function createVideoJob(request, env, ctx) {
  const actor = await requireUser(request, env);
  if (backgroundActors.has(request)) throw apiError("פעולה זו מיועדת למשתמשים.", 403, "video_scope_denied");
  await consumeRateLimit(env, `video-job:${actor.uid}`, 10, 3600000, "נשלחו יותר מדי סרטונים. נסה שוב בעוד שעה.", "video_job_rate_limit");
  const form = await request.formData().catch(() => null);
  if (!form) throw apiError("הבקשה אינה תקינה.", 400, "video_job_invalid");
  let payload = {};
  try { payload = JSON.parse(String(form.get("job") || "{}")); } catch { throw apiError("הבקשה אינה תקינה.", 400, "video_job_invalid"); }
  const requested = [...new Set((Array.isArray(payload.imageIds) ? payload.imageIds : []).map(id => { try { return safeImageId(id); } catch { return ""; } }).filter(Boolean))].slice(0, VIDEO_JOB_MAX_ITEMS);
  const imageIds = requested.length ? await existingApprovedIds(env, requested) : [];
  if (!imageIds.length) throw apiError("אין בבקשה תמונות מאושרות שאפשר להכניס לסרטון.", 400, "video_job_empty");

  const mine = await listJobRows(env, actor.uid, 20);
  if (mine.filter(row => ["queued", "rendering"].includes(row.job.status)).length >= VIDEO_JOB_MAX_ACTIVE_PER_USER) {
    throw apiError("כבר יש לך סרטונים בהכנה. המתן שיסתיימו ונסה שוב.", 429, "video_job_active_limit");
  }
  const queued = await env.GALLERY_DB.prepare(
    "SELECT COUNT(*) AS total FROM gallery_documents WHERE collection_name = ? AND json_extract(data_json, '$.status') IN ('queued', 'rendering')"
  ).bind(VIDEO_JOBS_COLLECTION).first();
  if (Number(queued?.total) >= VIDEO_JOB_MAX_QUEUE) throw apiError("תור הסרטונים מלא כרגע. נסה שוב מאוחר יותר.", 503, "video_queue_full");

  const id = newJobId();
  const music = form.get("music");
  let hasMusic = false;
  if (music && typeof music === "object" && music.size) {
    if (music.size > VIDEO_JOB_MAX_MUSIC_BYTES) throw apiError("קובץ המוזיקה גדול מ־50MB.", 413, "video_music_too_large");
    if (!/^audio\//.test(String(music.type || ""))) throw apiError("קובץ המוזיקה אינו קובץ שמע.", 400, "video_music_invalid");
    await env.GALLERY_BUCKET.put(`${VIDEO_PREFIX}${id}/music`, music.stream(), { httpMetadata: { contentType: music.type } });
    hasMusic = true;
  }
  const now = Date.now();
  const job = {
    status: "queued",
    title: cleanText(payload.title, 120) || "סרטון",
    subtitle: cleanText(payload.subtitle, 120),
    outro: cleanText(payload.outro, 80),
    options: sanitizeVideoJobOptions(payload.options),
    brand: sanitizeVideoBrand(payload.brand),
    imageIds,
    hasMusic,
    progress: 0,
    createdAt: now,
    updatedAt: now
  };
  await saveJob(env, id, job, actor.uid);
  const dispatch = dispatchRenderWorkflow(env);
  if (ctx?.waitUntil) ctx.waitUntil(dispatch); else await dispatch;
  return json(request, { success: true, job: publicVideoJob(id, job), skipped: requested.length - imageIds.length });
}

async function listVideoJobs(request, env) {
  const actor = await requireUser(request, env);
  const rows = await listJobRows(env, actor.uid, 30);
  return json(request, { success: true, jobs: rows.map(row => publicVideoJob(row.id, row.job)) });
}

async function ownedJob(request, env, id) {
  const actor = await requireUser(request, env);
  const found = await readJob(env, id);
  // בקשה של משתמש אחר נראית כמו בקשה שאינה קיימת.
  if (!found || found.ownerUid !== actor.uid) throw apiError("הסרטון המבוקש אינו קיים.", 404, "video_job_not_found");
  return found;
}

async function readVideoJob(request, env, id) {
  const { job } = await ownedJob(request, env, id);
  const response = json(request, { success: true, job: publicVideoJob(id, job) });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

// קישור הורדה ישיר וחתום לזמן קצר: הדפדפן מוריד את הקובץ בעצמו (גם בטלפון),
// בלי לטעון אותו לזיכרון ובלי כותרת Authorization.
const DOWNLOAD_LINK_MS = 10 * 60000;

async function videoDownloadLink(request, env, id, url) {
  const { job } = await ownedJob(request, env, id);
  if (job.status !== "done") throw apiError("הסרטון עדיין לא מוכן.", 409, "video_job_not_ready");
  const expires = Date.now() + DOWNLOAD_LINK_MS;
  const signature = await signSessionPayload(env, `video-download:${id}:${expires}`);
  const link = new URL(`/video/jobs/${id}/file`, url.origin);
  link.searchParams.set("e", String(expires));
  link.searchParams.set("s", signature);
  const response = json(request, { success: true, url: link.href, expiresAt: expires });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function downloadFileName(title) {
  const base = String(title || "סרטון").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "סרטון";
  return `${base}.mp4`;
}

async function downloadVideoJob(request, env, id, url) {
  const expires = Number(url.searchParams.get("e"));
  const signature = String(url.searchParams.get("s") || "");
  if (!Number.isFinite(expires) || expires < Date.now() || expires > Date.now() + DOWNLOAD_LINK_MS + 60000 ||
      !constantTimeHexEqual(signature, await signSessionPayload(env, `video-download:${id}:${expires}`))) {
    throw apiError("קישור ההורדה פג. לחץ שוב על \"הורדה\".", 403, "video_link_expired");
  }
  const found = await readJob(env, id);
  if (!found || found.job.status !== "done") throw apiError("הסרטון המבוקש אינו קיים.", 404, "video_job_not_found");
  const object = await env.GALLERY_BUCKET.get(`${VIDEO_PREFIX}${id}/video.mp4`);
  if (!object) throw apiError("קובץ הסרטון לא נמצא.", 404, "video_file_missing");
  const name = downloadFileName(found.job.title);
  const headers = new Headers(corsHeaders(request, env));
  headers.set("Content-Type", "video/mp4");
  headers.set("Content-Length", String(object.size));
  headers.set("Content-Disposition", `attachment; filename="video.mp4"; filename*=UTF-8''${encodeURIComponent(name)}`);
  headers.set("Cache-Control", "private, no-store");
  return new Response(object.body, { status: 200, headers });
}

// הורדה כטקסט: סינון (למשל נטפרי) חוסם או מעכב קבצי וידאו גדולים, אבל מעביר JSON.
// הסרטון נשלח בחלקים של עד 4MB כמחרוזות base64, והדפדפן מרכיב מהם את ה-MP4.
// חלקי הטקסט (base64 ב-JSON) מוכנים מראש: הענן שיוצר את הסרטון מעלה אותם
// (text/<n>.json), וה-Worker רק מעביר אותם הלאה — בלי עבודת מעבד, כי המרת 4MB
// ל-base64 בכל בקשה חורגת ממגבלת זמן המעבד של Worker. סרטון ישן בלי חלקים
// מוכנים: ממירים בחלקים קטנים (512KB), כדי להישאר בתוך המגבלה.
//
// הפורמט הנוכחי (job.stream): MP4 מקוטע (fragmented) בחלקים של 2MB ב-stream/<n>.json,
// עם מחרוזת ה-codecs. כך הדפדפן מתחיל לנגן מהחלק הראשון (MediaSource) ולא מחכה
// לכל הקובץ, וחלק קטן נתקע פחות ומנסים אותו שוב מהר. textParts (4MB, text/<n>.json)
// נשאר רק לקריאה, לסרטונים שהוכנו לפני כן.
export const VIDEO_PART_BYTES = 4 * 1024 * 1024;
export const VIDEO_STREAM_PART_BYTES = 2 * 1024 * 1024;
export const VIDEO_FALLBACK_PART_BYTES = 512 * 1024;
const MAX_TEXT_PARTS = 2000;
const MAX_STREAM_ATTEMPTS = 3;
const textPartsOf = job => (Number.isInteger(job?.textParts) && job.textParts > 0 && job.textParts <= MAX_TEXT_PARTS ? job.textParts : 0);
export function streamOf(job) {
  const stream = job?.stream;
  const parts = Number(stream?.parts);
  const bytes = Number(stream?.bytes);
  if (!Number.isInteger(parts) || parts < 1 || parts > MAX_TEXT_PARTS || !Number.isInteger(bytes) || bytes < 1) return null;
  if (parts !== Math.ceil(bytes / VIDEO_STREAM_PART_BYTES)) return null;
  const codecs = typeof stream.codecs === "string" && /^[A-Za-z0-9.,\s]{1,80}$/.test(stream.codecs) ? stream.codecs.trim() : "";
  return { parts, bytes, codecs };
}

async function streamPartsPresent(env, id, parts) {
  for (const index of new Set([0, parts - 1])) {
    if (!(await env.GALLERY_BUCKET.head(`${VIDEO_PREFIX}${id}/stream/${index}.json`))) return false;
  }
  return true;
}

function textPartResponse(request, env, object) {
  const headers = new Headers(corsHeaders(request, env));
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  if (object.size) headers.set("Content-Length", String(object.size));
  return new Response(object.body, { status: 200, headers });
}

function bytesToBase64(bytes) {
  let binary = "";
  if (typeof bytes.toBase64 === "function") return bytes.toBase64();
  // apply ולא פיזור (...): מהיר בערך פי 5, וזמן המעבד של Worker מוגבל.
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

async function videoManifest(request, env, id) {
  const { job } = await ownedJob(request, env, id);
  if (job.status !== "done") throw apiError("הסרטון עדיין לא מוכן.", 409, "video_job_not_ready");
  const stream = streamOf(job);
  if (stream) {
    const response = json(request, { success: true, bytes: stream.bytes, parts: stream.parts, partBytes: VIDEO_STREAM_PART_BYTES,
      etag: `s${stream.bytes}p${stream.parts}`, type: "video/mp4", codecs: stream.codecs, fragmented: true,
      duration: Number(job.durationSeconds) || 0 });
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
  const head = await env.GALLERY_BUCKET.head(`${VIDEO_PREFIX}${id}/video.mp4`);
  if (!head) throw apiError("קובץ הסרטון לא נמצא.", 404, "video_file_missing");
  const textParts = textPartsOf(job);
  const partBytes = textParts ? VIDEO_PART_BYTES : VIDEO_FALLBACK_PART_BYTES;
  const parts = textParts || Math.ceil(head.size / partBytes);
  // התג משתנה אם הקובץ הוחלף, כדי שחלק ישן לא יתערבב בחדש.
  const response = json(request, { success: true, bytes: head.size, parts, partBytes, etag: String(head.etag || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 40), type: "video/mp4" });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

async function videoPart(request, env, id, index) {
  const { job } = await ownedJob(request, env, id);
  if (job.status !== "done") throw apiError("הסרטון עדיין לא מוכן.", 409, "video_job_not_ready");
  const stream = streamOf(job);
  const textParts = textPartsOf(job);
  if (stream || textParts) {
    if (index >= (stream ? stream.parts : textParts)) throw apiError("החלק המבוקש אינו קיים.", 404, "video_part_missing");
    const text = await env.GALLERY_BUCKET.get(`${VIDEO_PREFIX}${id}/${stream ? "stream" : "text"}/${index}.json`);
    if (!text) throw apiError("קובץ הסרטון לא נמצא.", 404, "video_file_missing");
    return textPartResponse(request, env, text);
  }
  const object = await env.GALLERY_BUCKET.get(`${VIDEO_PREFIX}${id}/video.mp4`, { range: { offset: index * VIDEO_FALLBACK_PART_BYTES, length: VIDEO_FALLBACK_PART_BYTES } });
  if (!object) throw apiError("קובץ הסרטון לא נמצא.", 404, "video_file_missing");
  const bytes = new Uint8Array(await object.arrayBuffer());
  if (!bytes.length) throw apiError("החלק המבוקש אינו קיים.", 404, "video_part_missing");
  const response = json(request, { success: true, index, data: bytesToBase64(bytes) });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

async function removeVideoJob(request, env, id) {
  const { job } = await ownedJob(request, env, id);
  if (job.status === "rendering") throw apiError("הסרטון בעיבוד כרגע. אפשר למחוק אותו כשיסתיים.", 409, "video_job_busy");
  await deleteJob(env, id);
  return json(request, { success: true });
}

// ציבורי ובלי פרטים: רק כמה בקשות ממתינות, כדי שה-workflow המתוזמן יסתיים מהר כשאין עבודה.
async function videoQueueSize(request, env) {
  const row = await env.GALLERY_DB.prepare(
    "SELECT COUNT(*) AS total FROM gallery_documents WHERE collection_name = ? AND (json_extract(data_json, '$.status') IN ('queued', 'rendering') OR (json_extract(data_json, '$.status') = 'done' AND COALESCE(json_extract(data_json, '$.stream.parts'), 0) = 0 AND COALESCE(json_extract(data_json, '$.streamAttempts'), 0) < ?))"
  ).bind(VIDEO_JOBS_COLLECTION, MAX_STREAM_ATTEMPTS).first();
  const response = json(request, { success: true, waiting: Number(row?.total) || 0 });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

// --- צד ה-workflow (אסימון bg1 של GitHub OIDC) ---

function requireRenderer(request) {
  if (!backgroundActors.has(request)) throw apiError("פעולה זו מיועדת לתהליך הרקע.", 403, "background_scope_denied");
}

// מנקה סרטונים שפג תוקפם, מחזיר לתור עבודה שנתקעה, ולוקח את הבקשה הוותיקה בתור.
async function claimNextVideoJob(request, env) {
  requireRenderer(request);
  const now = Date.now();
  const rows = await listJobRows(env, null, 200);
  for (const row of rows) {
    const { job } = row;
    const finished = job.finishedAt || job.updatedAt || 0;
    if (["done", "failed"].includes(job.status) && now - finished > VIDEO_JOB_KEEP_MS) await deleteJob(env, row.id);
    else if (job.status === "rendering" && now - (job.claimedAt || 0) > VIDEO_JOB_STALE_MS) {
      job.attempts = (Number(job.attempts) || 0) + 1;
      Object.assign(job, job.attempts >= 3 ? { status: "failed", error: "העיבוד נכשל כמה פעמים.", finishedAt: now } : { status: "queued", progress: 0 });
      await saveJob(env, row.id, job, row.ownerUid);
    }
  }
  const rowsNow = await listJobRows(env, null, 200);
  const next = rowsNow.find(row => row.job.status === "queued");
  if (!next) {
    // אין סרטון חדש לעבד: סרטון מוכן שאין לו עדיין חלקי צפייה (stream) —
    // הענן ממיר אותו ל-MP4 מקוטע ומכין את החלקים, כדי שינוגן תוך כדי טעינה.
    const streamRow = rowsNow.find(row => row.job.status === "done" && !streamOf(row.job) && (Number(row.job.streamAttempts) || 0) < MAX_STREAM_ATTEMPTS);
    if (!streamRow) return json(request, { success: true, job: null });
    streamRow.job.streamAttempts = (Number(streamRow.job.streamAttempts) || 0) + 1;
    await saveJob(env, streamRow.id, streamRow.job, streamRow.ownerUid);
    return json(request, { success: true, job: null, streamJob: { id: streamRow.id, size: Number(streamRow.job.size) || 0 } });
  }
  // תפיסה אטומית: רק ריצה אחת תצליח לעבור מ-queued ל-rendering.
  const claimed = { ...next.job, status: "rendering", claimedAt: now, progress: 0, updatedAt: now };
  const result = await env.GALLERY_DB.prepare(
    "UPDATE gallery_documents SET data_json = ?, updated_at = ? WHERE collection_name = ? AND document_id = ? AND json_extract(data_json, '$.status') = 'queued'"
  ).bind(JSON.stringify(claimed), now, VIDEO_JOBS_COLLECTION, next.id).run();
  if (!result?.meta?.changes) return json(request, { success: true, job: null, retry: true });
  return json(request, { success: true, job: { id: next.id, title: claimed.title, subtitle: claimed.subtitle, outro: claimed.outro || "", options: claimed.options, brand: claimed.brand || {}, imageIds: claimed.imageIds, hasMusic: Boolean(claimed.hasMusic) } });
}

// סרטון מוכן שחסרים לו חלקי צפייה: הענן קורא את ה-MP4, ממיר ומעלה את החלקים.
async function streamBackfillJob(request, env, id) {
  requireRenderer(request);
  const found = await readJob(env, id);
  if (!found || found.job.status !== "done" || streamOf(found.job)) throw apiError("הסרטון אינו ממתין להכנת חלקים.", 409, "video_stream_not_needed");
  return found;
}

async function videoJobSource(request, env, id) {
  await streamBackfillJob(request, env, id);
  const object = await env.GALLERY_BUCKET.get(`${VIDEO_PREFIX}${id}/video.mp4`);
  if (!object) throw apiError("קובץ הסרטון לא נמצא.", 404, "video_file_missing");
  return new Response(object.body, { headers: { "Content-Type": "video/mp4", "Content-Length": String(object.size) } });
}

async function videoJobStreamDone(request, env, id) {
  const { job, ownerUid } = await streamBackfillJob(request, env, id);
  const payload = await request.json().catch(() => ({}));
  const stream = streamOf({ stream: payload.stream });
  if (!stream) throw apiError("מספר החלקים אינו תואם.", 400, "video_stream_mismatch");
  if (!(await streamPartsPresent(env, id, stream.parts))) throw apiError("חלק חסר.", 409, "video_stream_missing");
  const oldTextParts = textPartsOf(job);
  job.stream = stream;
  delete job.textParts;
  await saveJob(env, id, job, ownerUid);
  // חלקי הטקסט הישנים כבר לא בשימוש.
  if (oldTextParts) await env.GALLERY_BUCKET.delete(Array.from({ length: oldTextParts }, (_, index) => `${VIDEO_PREFIX}${id}/text/${index}.json`)).catch(() => {});
  return json(request, { success: true });
}

async function rendererJob(request, env, id) {
  requireRenderer(request);
  const found = await readJob(env, id);
  if (!found || found.job.status !== "rendering") throw apiError("הבקשה אינה בעיבוד.", 409, "video_job_not_rendering");
  return found;
}

async function videoJobMusic(request, env, id) {
  await rendererJob(request, env, id);
  const object = await env.GALLERY_BUCKET.get(`${VIDEO_PREFIX}${id}/music`);
  if (!object) throw apiError("קובץ המוזיקה לא נמצא.", 404, "video_music_missing");
  return new Response(object.body, { headers: { "Content-Type": object.httpMetadata?.contentType || "application/octet-stream" } });
}

async function videoJobProgress(request, env, id) {
  const { job, ownerUid } = await rendererJob(request, env, id);
  const payload = await request.json().catch(() => ({}));
  job.progress = Math.max(0, Math.min(1, Number(payload.progress) || 0));
  await saveJob(env, id, job, ownerUid);
  return json(request, { success: true });
}

// העלאה בחלקים (R2 multipart), כי סרטון ארוך גדול ממגבלת גוף הבקשה.
async function videoJobUpload(request, env, id, url) {
  const action = url.pathname.split("/").pop();
  if (action === "stream") {
    requireRenderer(request);
    const found = await readJob(env, id);
    const allowed = found && (found.job.status === "rendering" || (found.job.status === "done" && !streamOf(found.job)));
    if (!allowed) throw apiError("הבקשה אינה בעיבוד.", 409, "video_job_not_rendering");
  } else {
    await rendererJob(request, env, id);
  }
  const key = `${VIDEO_PREFIX}${id}/video.mp4`;
  if (action === "stream") {
    const index = Number(url.searchParams.get("part"));
    if (!Number.isInteger(index) || index < 0 || index >= MAX_TEXT_PARTS) throw apiError("חלק לא תקין.", 400, "video_upload_invalid");
    const length = Number(request.headers.get("Content-Length"));
    if (!Number.isFinite(length) || length < 1 || length > 4 * 1024 * 1024) throw apiError("חלק לא תקין.", 400, "video_upload_invalid");
    await env.GALLERY_BUCKET.put(`${VIDEO_PREFIX}${id}/stream/${index}.json`, request.body, { httpMetadata: { contentType: "application/json" } });
    return json(request, { success: true });
  }
  if (action === "start") {
    const upload = await env.GALLERY_BUCKET.createMultipartUpload(key, { httpMetadata: { contentType: "video/mp4" } });
    return json(request, { success: true, uploadId: upload.uploadId });
  }
  const uploadId = String(url.searchParams.get("uploadId") || "");
  if (!uploadId || uploadId.length > 1000) throw apiError("העלאה לא תקינה.", 400, "video_upload_invalid");
  const upload = env.GALLERY_BUCKET.resumeMultipartUpload(key, uploadId);
  if (action === "part") {
    const partNumber = Number(url.searchParams.get("part"));
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 1000) throw apiError("חלק לא תקין.", 400, "video_upload_invalid");
    const part = await upload.uploadPart(partNumber, request.body);
    return json(request, { success: true, part: { partNumber: part.partNumber, etag: part.etag } });
  }
  if (action === "complete") {
    const payload = await request.json().catch(() => ({}));
    const parts = (Array.isArray(payload.parts) ? payload.parts : []).map(part => ({ partNumber: Number(part.partNumber), etag: String(part.etag || "") }));
    const object = await upload.complete(parts);
    return json(request, { success: true, size: object.size });
  }
  throw apiError("הפעולה אינה נתמכת.", 405, "method_not_allowed");
}

async function finishVideoJob(request, env, id) {
  const { job, ownerUid } = await rendererJob(request, env, id);
  const payload = await request.json().catch(() => ({}));
  const now = Date.now();
  if (payload.ok) {
    const head = await env.GALLERY_BUCKET.head(`${VIDEO_PREFIX}${id}/video.mp4`);
    if (!head) throw apiError("קובץ הסרטון לא הועלה.", 409, "video_file_missing");
    const stream = streamOf({ stream: payload.stream });
    const streamReady = Boolean(stream) && stream.bytes === head.size && (await streamPartsPresent(env, id, stream.parts));
    Object.assign(job, { status: "done", progress: 1, size: head.size, durationSeconds: Number(payload.durationSeconds) || 0, finishedAt: now, error: "",
      stream: streamReady ? stream : null });
  } else {
    Object.assign(job, { status: "failed", finishedAt: now, error: cleanText(payload.error, 200) || "יצירת הסרטון נכשלה." });
  }
  await env.GALLERY_BUCKET.delete(`${VIDEO_PREFIX}${id}/music`);
  await saveJob(env, id, job, ownerUid);
  return json(request, { success: true });
}

// הנתב: מחזיר Response לנתיבי /video, או null.
export async function handleVideoRequest(request, env, url, ctx) {
  const path = url.pathname;
  const method = request.method;
  if (path === "/video/jobs" && method === "POST") return createVideoJob(request, env, ctx);
  if (path === "/video/jobs" && method === "GET") return listVideoJobs(request, env);
  if (path === "/video/queue/size" && method === "GET") return videoQueueSize(request, env);
  if (path === "/video/queue/next" && method === "POST") return claimNextVideoJob(request, env);
  const match = /^\/video\/jobs\/([^/]+)(\/.*)?$/.exec(path);
  if (!match) return null;
  const id = safeJobId(match[1]);
  const rest = match[2] || "";
  if (!rest && method === "GET") return readVideoJob(request, env, id);
  if (!rest && method === "DELETE") return removeVideoJob(request, env, id);
  if (rest === "/drive" && method === "POST") {
    const { job } = await ownedJob(request, env, id);
    if (job.status !== "done") throw apiError("Video not ready", 409, "video_job_not_ready");
    return uploadOriginalToDrive(request, env, `${VIDEO_PREFIX}${id}/video.mp4`, downloadFileName(job.title));
  }
  if (rest === "/manifest" && method === "GET") return videoManifest(request, env, id);
  const partMatch = /^\/part\/(\d{1,4})$/.exec(rest);
  if (partMatch && method === "GET") return videoPart(request, env, id, Number(partMatch[1]));
  if (rest === "/link" && method === "POST") return videoDownloadLink(request, env, id, url);
  if (rest === "/file" && method === "GET") return downloadVideoJob(request, env, id, url);
  if (rest === "/music" && method === "GET") return videoJobMusic(request, env, id);
  if (rest === "/progress" && method === "POST") return videoJobProgress(request, env, id);
  if (/^\/upload\/(start|complete)$/.test(rest) && method === "POST") return videoJobUpload(request, env, id, url);
  if ((rest === "/upload/part" || rest === "/upload/stream") && method === "PUT") return videoJobUpload(request, env, id, url);
  if (rest === "/finish" && method === "POST") return finishVideoJob(request, env, id);
  if (rest === "/source" && method === "GET") return videoJobSource(request, env, id);
  if (rest === "/stream-done" && method === "POST") return videoJobStreamDone(request, env, id);
  return null;
}
