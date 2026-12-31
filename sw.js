// מעטפת האפליקציה והסמל נשמרים לעבודה מהירה וגם במצב לא מקוון.
// שם המטמון נושא מספר גרסה; העלאת המספר מפילה את הגרסאות הישנות ב-activate.
const CACHE_VERSION = "v98";
const CACHE_NAME = `simchat-gallery-shell-${CACHE_VERSION}`;
const CACHE_PREFIX = "simchat-gallery-shell-";

// קבצי הליבה של האתר. index.html נשמר כאן רק כגיבוי למצב לא מקוון —
// הניווט עצמו תמיד מנסה קודם את הרשת כדי שלא יישאר עותק ישן לנצח.
// chat.js אינו כאן בכוונה: הוא נטען בייבוא דינמי רק למשתמש מחובר, ואין
// טעם להוריד אותו מראש לאורח. הוא נכנס למטמון בשימוש הראשון בו.
// chat-admin.js, popup-admin.js ו-download-privacy-admin.js הם מודולי ניהול, ולכן גם הם נשארים בחוץ.
// admin.html ומודולי הניהול אינם כאן בכוונה, מאותו טעם: הם שייכים למנהל
// בלבד ונכנסים למטמון רק כשהוא פותח את לוח הניהול. גם face-index.js
// ו-drive-sync.js הם כלי ניהול ולכן אינם נטענים מראש לאורח.
// media-edit-ui.js (עורך הסיבוב והחיתוך) ו-manual-order-ui.js (מצב "סדר ידני")
// נטענים בדף הגלריה רק למנהל, ולכן גם הם אינם כאן. media-edit-canvas.js כן:
// צופה רגיל צריך אותו להורדה של תמונה ערוכה.
// people.js ו-people-model.js (אנשים בגלריה ו"התמונות שלי") נטענים בייבוא
// דינמי, אך נשמרים מראש כמו face-search.js, כי הם חלק מדף הגלריה עצמו.
// כך גם my-uploads.js ("ההעלאות שלי"), invite-link.js (קישור הזמנה לאירוע)
// ו-users-model.js שהם נשענים עליו. manual-tags.js (תיוג ידני, למנהלים) ו-
// invites-admin.js (לוח הניהול) הם כלי ניהול ונשארים בחוץ, ו-content-hash.js
// נטען רק בהעלאה, כמו upload-queue.js.
// icon-512.png (כ-190KB) אינו במעטפת: הוא נדרש רק בהתקנה למסך הבית,
// ונכנס למטמון כשהדפדפן מבקש אותו. הורדה מראש שלו האטה כל כניסה ראשונה.
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./hakafot.css",
  "./tailwind.generated.css",
  "./app.js",
  "./error-monitor.js",
  "./session-ui.js",
  "./returning-account.js",
  "./access-request.js",
  "./gallery.js",
  "./media-text-video.js",
  "./media-worker.js",
  "./gallery-feed.js",
  "./gallery-layout.js",
  "./gallery-random.js",
  "./first-load.js",
  "./hero-mosaic.js",
  "./motion.js",
  "./hakafa-orbit.js",
  "./hakafa-ui.js",
  "./hakafa-threads.js",
  "./lightbox-filmstrip.js",
  "./command-palette.js",
  "./command-palette-model.js",
  "./first-visit-intro.js",
  "./intro-flight.js",
  "./search-history.js",
  "./search-history-ui.js",
  "./search-suggest.js",
  "./search-suggest-ui.js",
  "./gallery-navigation.js",
  "./gallery-navigation-ui.js",
  "./gallery-timeline.js",
  "./gallery-timeline-ui.js",
  "./gallery-filter-panel.js",
  "./zip-writer.js",
  "./download-privacy.js",
  "./download-privacy-ui.js",
  "./print-album.js",
  "./print-album-ui.js",
  "./media-variants.js",
  "./folder-tree.js",
  "./gallery-folders.js",
  "./manual-order.js",
  "./media-edit.js",
  "./media-edit-canvas.js",
  "./video-hover-preview.js",
  "./new-since.js",
  "./folder-preview.js",
  "./capture-date.js",
  "./hebrew-date.js",
  "./hebrew-date-range.js",
  "./video-length.js",
  "./scene-tags.js",
  "./media-description.js",
  "./media-alt.js",
  "./lightbox-math.js",
  "./lightbox-gestures.js",
  "./lightbox-slideshow.js",
  "./big-screen.js",
  "./big-screen-model.js",
  "./media-link.js",
  "./session-auth.js",
  "./popup-announcement.js",
  "./face-search.js",
  "./people.js",
  "./people-model.js",
  "./users-model.js",
  "./my-uploads.js",
  "./invite-link.js",
  "./cloudflare-client.js",
  "./api-environment.js",
  "./auto-update.js",
  "./usage-beacon.js",
  "./manifest.webmanifest",
  "./favicon-32.png",
  "./icon-192.png"
];

// כתובות שתשובתן פרטית למשתמש ואסור לשמור אותן במטמון.
const PRIVATE_PATH_PATTERN = /\/(?:drive|auth|login|logout|token|session|user|users|admin|chat|permission|permissions|api)(?:\/|$)/i;

// נכסי מנוע זיהוי הפנים. אין טעינה מוקדמת שלהם, אך אחרי שהמשתמש
// פתח את חיפוש הפנים פעם אחת מותר לשמור אותם לשימוש הבא.
const FACE_ASSET_PATTERN = /\/face-assets\//i;
// נכסי המנוע אינם משתנים עם קוד האתר, ולכן יש להם מספר גרסה נפרד: תיקון
// בקוד לא יגרור הורדה מחדש של מודלי הזיהוי באמצע אינדוקס.
const FACE_ASSET_VERSION = "faceapi-1.7.15-ssd-l68-r1";
const FACE_CACHE_NAME = `simchat-gallery-face-${FACE_ASSET_VERSION}`;
const FACE_CACHE_PREFIX = "simchat-gallery-face-";

const STATIC_DESTINATIONS = new Set(["style", "script", "image", "font", "manifest"]);

// ---------------------------------------------------------------------------
// תמונות כטקסט מעורבל — אותו מנגנון של הצ'אט.
// נטפרי חוסם או מעכב תמונות ווידאו שמגיעים מהרשת, אבל מעביר טקסט. לכן כל
// קובץ מדיה של ה-Worker (/media/...) לא יורד כקובץ תמונה: ה-Service Worker
// מבקש אותו כחלקים של JSON עם base64 (‎?b64=1, ‏2MB כל חלק, 4 במקביל, עד 5
// ניסיונות לחלק, וחלק שנתקע מבוטל אחרי 30 שניות). כל בייט עבר בשרת XOR עם
// מפתח לפי מיקומו, כך שהטקסט לא מזוהה כתמונה; כאן הבייטים חוזרים לקדמותם
// והדף מקבל תמונה רגילה. ה-<img>, ה-srcset וה-<picture> שבאתר לא השתנו.
// ---------------------------------------------------------------------------
const MEDIA_TEXT_STEP = 2 * 1024 * 1024;
const MEDIA_TEXT_PARALLEL = 4;
const MEDIA_TEXT_WAIT_MS = 30000;
const MEDIA_TEXT_TRIES = 5;
// ה-Worker של הייצור ושל הניסוי (גם בחשבון הישן וגם בחשבון בתשלום).
const MEDIA_TEXT_HOST = /^simchas-gallery-api(?:-staging)?\.[a-z0-9-]+\.workers\.dev$/i;
// נתיבים תחת /media/ שאינם קובץ מדיה: בדיקת בייטים וסטטיסטיקת התצוגות.
const MEDIA_TEXT_EXCLUDED = /^\/media\/(?:probe\/|variants\/stats$|variants$|taken-at$)/i;

function isMediaTextRequest(request, url) {
  if (request.method !== "GET") return false;
  if (!MEDIA_TEXT_HOST.test(url.hostname)) return false;
  if (!url.pathname.startsWith("/media/") || MEDIA_TEXT_EXCLUDED.test(url.pathname)) return false;
  return !url.searchParams.has("b64");
}

const mediaMaskKey = index => (index * 13 + 91) & 255;
function unmaskMediaBytes(bytes, start) {
  for (let index = 0; index < bytes.length; index += 1) bytes[index] ^= mediaMaskKey(start + index);
  return bytes;
}

function base64ToBytes(text) {
  if (typeof Uint8Array.fromBase64 === "function") return Uint8Array.fromBase64(text);
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function mediaPartBytes(part) {
  const bytes = base64ToBytes(part.data || "");
  return part.x ? unmaskMediaBytes(bytes, Number(part.start) || 0) : bytes;
}

// השרת עדיין לא תומך במצב הטקסט (למשל לפני פריסת ה-Worker): חוזרים להורדה הרגילה.
class MediaTextUnsupported extends Error {}

// החלקים לא יורדים מ-workers.dev (נטפרי חוסם אותו), אלא דרך הגשר ב-Supabase,
// בדיוק כמו בצ'אט (supabase/functions/gallery-media).
const MEDIA_TEXT_BRIDGE = "https://ydcfafijktzasrkkxyux.supabase.co/functions/v1/gallery-media";

function mediaTextUrl(url, start, end) {
  const target = new URL(MEDIA_TEXT_BRIDGE + url.pathname);
  if (/-staging\./i.test(url.hostname)) target.searchParams.set("env", "staging");
  // גרסת העריכה: אותו קובץ נכתב מחדש אחרי סיבוב או חיתוך, והתשובה נשמרת
  // במטמון לשנה. בלי הגרסה הייתה מוגשת התצוגה שמלפני העריכה.
  const version = url.searchParams.get("v");
  if (version) target.searchParams.set("v", version);
  target.searchParams.set("b64", "1");
  target.searchParams.set("range", `bytes=${start}-${end}`);
  return target.href;
}

function mediaTextHeaders(request) {
  const headers = {};
  const authorization = request.headers.get("Authorization");
  if (authorization) headers.Authorization = authorization;
  return headers;
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// חלק אחד. null = הטווח מעבר לסוף הקובץ (416).
async function fetchMediaTextPart(request, url, start, end) {
  let lastError = null;
  for (let attempt = 0; attempt < MEDIA_TEXT_TRIES; attempt += 1) {
    if (attempt) await wait(700 * attempt);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), MEDIA_TEXT_WAIT_MS);
    try {
      const response = await fetch(mediaTextUrl(url, start, end), {
        headers: mediaTextHeaders(request),
        mode: "cors",
        credentials: "omit",
        signal: controller.signal
      });
      if (response.status === 416) return null;
      const json = (response.headers.get("content-type") || "").includes("json");
      if (response.ok && !json) throw new MediaTextUnsupported("text mode unsupported");
      if (!response.ok) {
        lastError = new Error(`media text part failed (${response.status})`);
        if (response.status < 500) break;
        continue;
      }
      const part = await response.json();
      if (typeof part.data !== "string") throw new MediaTextUnsupported("text mode unsupported");
      return part;
    } catch (error) {
      if (error instanceof MediaTextUnsupported) throw error;
      lastError = error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error("media text part failed");
}

function mediaHeaders(type, length) {
  return {
    "Content-Type": type || "application/octet-stream",
    "Content-Length": String(length),
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store"
  };
}

// בקשה עם Range (נגן הווידאו): חלק אחד, ותשובת 206 כמו מהשרת.
async function mediaTextRangeResponse(request, url, rangeHeader) {
  const match = /^bytes=(\d+)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), start + MEDIA_TEXT_STEP - 1) : start + MEDIA_TEXT_STEP - 1;
  const part = await fetchMediaTextPart(request, url, start, end);
  if (!part) return new Response(null, { status: 416 });
  const bytes = mediaPartBytes(part);
  const total = Number(part.total) || bytes.length;
  return new Response(bytes, {
    status: 206,
    headers: {
      ...mediaHeaders(part.type, bytes.length),
      "Content-Range": `bytes ${start}-${start + bytes.length - 1}/${total}`
    }
  });
}

// הקובץ כולו: החלק הראשון, ואחריו שאר החלקים 4 במקביל, כל חלק במקומו.
async function mediaTextFullResponse(request, url) {
  const first = await fetchMediaTextPart(request, url, 0, MEDIA_TEXT_STEP - 1);
  if (!first) return new Response(new Uint8Array(0), { headers: mediaHeaders("application/octet-stream", 0) });
  const total = Number(first.total) || Number(first.size) || 0;
  const offsets = [];
  for (let offset = MEDIA_TEXT_STEP; offset < total; offset += MEDIA_TEXT_STEP) offsets.push(offset);
  const rest = new Array(offsets.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(MEDIA_TEXT_PARALLEL, offsets.length) }, async () => {
    while (next < offsets.length) {
      const index = next;
      next += 1;
      const part = await fetchMediaTextPart(request, url, offsets[index], offsets[index] + MEDIA_TEXT_STEP - 1);
      rest[index] = part ? mediaPartBytes(part) : new Uint8Array(0);
    }
  }));
  const blob = new Blob([mediaPartBytes(first), ...rest], { type: first.type || "application/octet-stream" });
  return new Response(blob, { status: 200, headers: mediaHeaders(blob.type, blob.size) });
}

async function mediaTextResponse(request, url) {
  const isImage = request.destination === "image";
  try {
    const rangeHeader = request.headers.get("Range");
    if (rangeHeader) {
      const ranged = await mediaTextRangeResponse(request, url, rangeHeader);
      if (ranged) return ranged;
    }
    return await mediaTextFullResponse(request, url);
  } catch (error) {
    // תמונה לעולם לא יורדת כקובץ תמונה מהרשת, אלא אם השרת עוד לא תומך במצב
    // הטקסט. וידאו והורדות חוזרים להורדה הרגילה כגיבוי.
    if (error instanceof MediaTextUnsupported || !isImage) return fetch(request);
    return Response.error();
  }
}

// כל דף נשמר תחת הכתובת שלו. ניווט לשורש נחשב לדף הגלריה.
function navigationCacheKey(url) {
  const page = url.pathname.split("/").pop();
  return page && /\.html$/i.test(page) ? `./${page}` : "./index.html";
}

self.addEventListener("install", event => {
  // ההתקנה אינה מחכה למעטפת: בכניסה ראשונה הגלריה ממתינה לשליטה
  // (media-worker.js), וכל קובץ שיורד כאן היה מעכב את התמונה הראשונה.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          // נמחקות רק גרסאות ישנות של המטמון של האתר עצמו.
          .filter(key => (key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            || (key.startsWith(FACE_CACHE_PREFIX) && key !== FACE_CACHE_NAME))
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// דף שנטען בלי שליטה של ה-Service Worker (רענון "קשה", Ctrl+F5 או Shift+רענון)
// מבקש ממנו לקחת שליטה מיד: אחרת התמונות שלו יורדות בדרך הרגילה, ונטפרי חוסם
// אותן עד הרענון הבא (app.js, reloadBrokenImagesWhenMediaWorkerControls).
self.addEventListener("message", event => {
  if (event.data === "claim-clients") event.waitUntil(self.clients.claim());
  if (event.data === "cache-shell") event.waitUntil(cacheMissingShell());
});

// המעטפת לשימוש לא מקוון יורדת כשהדף כבר נטען ושקט (app.js מבקש), ורק מה
// שחסר בה. קובץ חסר בודד אינו מכשיל את השאר, והכניסה הבאה תשלים אותו.
async function cacheMissingShell() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.allSettled(APP_SHELL.map(async asset => {
    if (!(await cache.match(asset))) await cache.add(asset);
  }));
}

// stale-while-revalidate: מגיש מיד מהמטמון ומרענן ברקע לפעם הבאה.
// תשובה חוצת-מקור מגיעה כ-opaque (status 0) ועדיין ניתנת לשמירה; כישלון
// שמירה נבלע כדי שלעולם לא יפיל את הבקשה עצמה.
function staleWhileRevalidate(request, cacheName) {
  return caches.open(cacheName).then(cache =>
    cache.match(request).then(cached => {
      const network = fetch(request)
        .then(response => {
          if (response && (response.ok || response.type === "opaque")) {
            cache.put(request, response.clone()).catch(() => {});
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
}

// ב-HTTP cache של הדפדפן קובץ נחשב טרי עד עשר דקות (max-age של GitHub Pages),
// ולכן רענון מיד אחרי פריסה היה עלול להביא קוד ישן מהמטמון. no-cache מאמת
// כל קובץ מול השרת (304 כשאין שינוי), כך שרענון אחרי פריסה מביא תמיד את
// הגרסה החדשה — זה מה שמאפשר ל-auto-update.js לרענן את הדף מיד.
// בקשת ניווט אינה ניתנת לשכפול עם הגדרות, והדפדפן ממילא מאמת את הדף ברענון.
function freshRequest(request) {
  if (request.mode === "navigate") return request;
  try {
    return new Request(request, { cache: "no-cache" });
  } catch {
    return request;
  }
}

// קודם רשת, ובנפילה בלבד חוזרים למטמון. מתאים לקוד של האתר: גרסה חדשה
// מגיעה למשתמש כבר בטעינה הראשונה אחרי פריסה, והמטמון נשאר גיבוי לאופליין.
function networkFirst(request, cacheName) {
  return fetch(freshRequest(request))
    .then(response => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(cacheName).then(cache => cache.put(request, copy)).catch(() => {});
      }
      return response;
    })
    .catch(() => caches.match(request, { cacheName }).then(cached => cached || caches.match(request)));
}

// התבנית של Vite: שם, מקף ו-8 תווי גיבוב. קובצי המקור אינם תחת assets/.
const HASHED_ASSET_PATTERN = /\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.(?:js|css)$/;

function cacheFirst(request, cacheName) {
  return caches.match(request, { cacheName })
    .catch(() => undefined)
    .then(cached => cached || fetch(request).then(response => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(cacheName).then(cache => cache.put(request, copy)).catch(() => {});
      }
      return response;
    }));
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // קובצי המדיה של ה-Worker יורדים כטקסט מעורבל (ראו למעלה).
  if (isMediaTextRequest(request, url)) {
    event.respondWith(mediaTextResponse(request, url));
    return;
  }

  // סימון הגרסה של האתר נקרא תמיד מהרשת: הוא הדרך לגלות שעלתה פריסה חדשה.
  if (/\/version\.json$/i.test(url.pathname)) return;

  // נכסי מנוע זיהוי הפנים מגיעים מה-Worker ולכן נבדקים לפני סינון המקור.
  if (FACE_ASSET_PATTERN.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request, FACE_CACHE_NAME));
    return;
  }

  if (url.origin !== self.location.origin) return;

  // תשובות פרטיות של Drive, התחברות, הרשאות ו-API לעולם אינן נשמרות.
  if (PRIVATE_PATH_PATTERN.test(url.pathname)) return;

  // ניווט ודפי HTML: קודם רשת, ורק בנפילה חוזרים למטמון.
  // לאתר יש יותר מדף אחד (הגלריה ולוח הניהול), ולכן כל ניווט נשמר תחת
  // הדף שלו. שמירה קשיחה תחת index.html הייתה מגישה את הגלריה גם למי
  // שביקש את admin.html במצב לא מקוון.
  if (request.mode === "navigate" || /\.html$/i.test(url.pathname)) {
    const pageKey = navigationCacheKey(url);
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(pageKey, copy));
          }
          return response;
        })
        .catch(() => caches.match(pageKey, { cacheName: CACHE_NAME })
          .then(cached => cached || caches.match(pageKey)))
    );
    return;
  }

  // קבצים מגובבים של הבנייה (assets/app-<hash>.js): השם משתנה עם התוכן, ולכן
  // עותק שמור לעולם אינו ישן ואין טעם לאמת אותו מול השרת בכל כניסה.
  if (HASHED_ASSET_PATTERN.test(url.pathname)) {
    event.respondWith(cacheFirst(request, CACHE_NAME));
    return;
  }

  // קוד האתר. stale-while-revalidate היה מגיש כאן את הגרסה הישנה מהמטמון
  // ומרענן רק לפעם הבאה, כך שאחרי כל פריסה הטעינה הראשונה עדיין הריצה קוד ישן.
  if (request.destination === "script" || request.destination === "style"
    || /\.(?:css|js|mjs)$/i.test(url.pathname)) {
    event.respondWith(networkFirst(request, CACHE_NAME));
    return;
  }

  // אייקונים, גופנים וקבצים סטטיים אחרים משתנים לעתים רחוקות.
  if (STATIC_DESTINATIONS.has(request.destination) || /\.(?:png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request, CACHE_NAME));
  }
});
