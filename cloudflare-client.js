import { resolveApiBaseUrl } from "./api-environment.js";

// הכתובת נקבעת ב-api-environment.js, במקום אחד לכל המודולים: הייצור כברירת
// מחדל, ה-Worker של סביבת הניסוי ב-*.pages.dev וב-localhost, ו-‎?api= לדריסה.
const API_BASE_URL = resolveApiBaseUrl();
const TOKEN_STORAGE_KEY = "simchas_gallery_google_id_token";
const GOOGLE_WEB_CLIENT_ID = "601586229891-giorl13mdpu7kfbeb6h2aj6qjpkphmmo.apps.googleusercontent.com";

// ✅ FIX: הגדלת buffer מ-60 שניות ל-5 דקות למניעת בקשות כושלות ברגע האחרון
const TOKEN_EXPIRY_BUFFER_MS = 5 * 60 * 1000;

// אסימון ההתחברות של השרת תקף שנה, והתוקף מתגלגל: כל ביקור שחל יותר
// מיממה אחרי הנפקת האסימון מחדש אותו ברקע, וכך תאריך הפקיעה מתרחק שוב
// בשנה. בלי זה היה לאסימון תאריך פקיעה קבוע, ומי שלא ביקר בדיוק בשבוע
// שלפניו נותק ונדרש להתחבר מחדש — "האתר לא זוכר משתמשים".
// הרשת לא נטרדת: חידוש נעשה לכל היותר פעם ביממה לכל דפדפן.
const SESSION_RENEW_AFTER_MS = 24 * 60 * 60 * 1000;
// רשת ביטחון: אסימון שתוקפו עומד לפוג מתחדש בכל מקרה, גם אם הונפק
// לפני פחות מיממה (למשל אסימון Google קצר־טווח שעדיין לא הוחלף).
const SESSION_RENEW_BEFORE_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_RENEW_CHECK_INTERVAL_MS = 60 * 60 * 1000;
const SESSION_RENEW_RETRY_DELAY_MS = 10 * 60 * 1000;

// ✅ FIX: הפחתת מספר הניסיונות מ-80 ל-30 (7.5 שניות מקס' במקום 20)
const GOOGLE_LIBRARY_MAX_ATTEMPTS = 30;
const EMPTY_FOLDER_CLEANUP_AFTER_DELETE_MS = 3 * 1000;
const EMPTY_FOLDER_CLEANUP_AFTER_WRITE_MS = 90 * 1000;
// גודל העמוד שנשלח ל־Worker. אוסף גדול נטען בכמה עמודים ברצף.
const DATA_PAGE_SIZE = 1000;
// שדות ש-where(field, '==', value) מתורגם עבורם לסינון ב-SQL בצד השרת.
// הרשימה זהה ל-DATA_FILTER_FIELDS שב-Worker.
const SERVER_FILTER_FIELDS = new Set(["folderId", "status", "mediaType", "uploadedBy"]);
// כמה מזהים נשלחים בבקשת ?ids= אחת (ה-Worker מקבל עד 200).
const DATA_IDS_CHUNK = 100;
// מטמון ETag בזיכרון: כתובת → {etag, payload}. בבקשת GET חוזרת נשלח
// If-None-Match, ו-304 מחזיר את התשובה השמורה בלי להוריד את הגוף שוב.
const ETAG_CACHE_LIMIT = 200;
const etagCache = new Map();

const authState = { currentUser: null, listeners: new Set(), ready: false };
let emptyFolderCleanupTimer = null;
let emptyFolderCleanupRunning = false;

function decodeJwtPayload(token) {
  try {
    const part = String(token || "").split(".")[1];
    if (!part) return null;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(padded), char => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

function tokenIsUsable(token) {
  const payload = decodeJwtPayload(token);
  // ✅ FIX: שימוש ב-TOKEN_EXPIRY_BUFFER_MS במקום 60_000 הקשיח
  return Boolean(payload?.sub && Number(payload.exp || 0) * 1000 > Date.now() + TOKEN_EXPIRY_BUFFER_MS);
}

function tokenNeedsRenewal(token) {
  const payload = decodeJwtPayload(token);
  if (!payload?.sub) return false;
  if (Number(payload.exp || 0) * 1000 - Date.now() < SESSION_RENEW_BEFORE_MS) return true;
  // אסימון בלי זמן הנפקה (iat) הוא אסימון מגרסה ישנה: מחדשים אותו מיד
  // כדי שיקבל את התוקף המתגלגל.
  const issuedAt = Number(payload.iat || 0) * 1000;
  return !issuedAt || Date.now() - issuedAt >= SESSION_RENEW_AFTER_MS;
}

// ההתחברות נשמרת ב־localStorage ולא ב־sessionStorage: sessionStorage נמחק
// בכל סגירת לשונית ואינו משותף בין לשוניות, ולכן הוא חייב את המשתמש להתחבר
// מחדש בכל כניסה לאתר. בדפדפן שחוסם אחסון ההתחברות נשמרת בזיכרון בלבד.
const memoryTokenStore = new Map();

function persistentStorage() {
  try {
    if (typeof localStorage !== "undefined" && localStorage) return localStorage;
  } catch { /* הדפדפן חוסם גישה לאחסון */ }
  return null;
}

function legacyStorage() {
  try {
    if (typeof sessionStorage !== "undefined" && sessionStorage) return sessionStorage;
  } catch { /* הדפדפן חוסם גישה לאחסון */ }
  return null;
}

function readStoredToken() {
  const storage = persistentStorage();
  let persistentStorageWorks = false;
  if (storage) {
    try {
      const stored = storage.getItem(TOKEN_STORAGE_KEY);
      persistentStorageWorks = true;
      if (stored) return stored;
    } catch { /* הדפדפן חוסם גישה לאחסון */ }
  }

  // האחסון הקבוע הוא מקור האמת, גם כשהוא ריק: ריק פירושו שיצאו מהחשבון.
  // העותק בזיכרון משמש רק בדפדפן שחוסם אחסון קבוע לגמרי. אחרת לשונית
  // שכתבה אסימון בעצמה הייתה מחזירה אותו לחיים אחרי התנתקות בלשונית אחרת,
  // וההתנתקות לא הייתה מתפשטת.
  if (!persistentStorageWorks && memoryTokenStore.has(TOKEN_STORAGE_KEY)) {
    return memoryTokenStore.get(TOKEN_STORAGE_KEY);
  }

  // התחברות שנשמרה בגרסה קודמת עוברת פעם אחת לאחסון הקבוע.
  try {
    const legacy = legacyStorage()?.getItem(TOKEN_STORAGE_KEY);
    if (legacy) {
      writeStoredToken(legacy);
      return legacy;
    }
  } catch { /* הדפדפן חוסם גישה לאחסון */ }

  return "";
}

function writeStoredToken(token) {
  const value = String(token || "");
  memoryTokenStore.set(TOKEN_STORAGE_KEY, value);
  try { persistentStorage()?.setItem(TOKEN_STORAGE_KEY, value); } catch { /* אחסון מלא או חסום */ }
}

function clearStoredToken() {
  memoryTokenStore.delete(TOKEN_STORAGE_KEY);
  try { persistentStorage()?.removeItem(TOKEN_STORAGE_KEY); } catch { /* הדפדפן חוסם גישה לאחסון */ }
  try { legacyStorage()?.removeItem(TOKEN_STORAGE_KEY); } catch { /* הדפדפן חוסם גישה לאחסון */ }
}

function userFromToken(token) {
  const payload = decodeJwtPayload(token);
  if (!payload?.sub) return null;
  return {
    uid: String(payload.sub),
    email: String(payload.email || ""),
    emailVerified: payload.email_verified === true || payload.email_verified === "true",
    displayName: String(payload.name || payload.given_name || "משתמש Google"),
    photoURL: String(payload.picture || ""),
    isAnonymous: false,
    providerData: [{ providerId: "google.com" }],
    async getIdToken() {
      return ensureUsableToken();
    }
  };
}

// מחזירה אסימון תקף לשליחה לשרת. אסימון שתוקפו פג מנסה קודם להתחדש מול
// השרת, וההתנתקות מתרחשת רק אם גם החידוש נכשל.
async function ensureUsableToken() {
  const storedToken = readStoredToken();
  if (tokenIsUsable(storedToken)) return storedToken;

  const renewedToken = await renewSessionToken();
  if (tokenIsUsable(renewedToken)) return renewedToken;

  await setGoogleIdToken("");
  const error = new Error("תוקף ההתחברות הסתיים. התחבר מחדש.");
  error.code = "unauthenticated";
  throw error;
}

function notifyAuthListeners() {
  for (const listener of authState.listeners) {
    queueMicrotask(() => listener(authState.currentUser));
  }
}

// חידוש האסימון מחליף רק את פרטי ההתחברות השמורים. המאזינים מקבלים עדכון
// אך ורק כשזהות המשתמש עצמה משתנתה — כניסה, יציאה או החלפת חשבון — כדי
// שחידוש שקט לא יגרום לטעינה מחדש של הגלריה ושל מאזיני הניהול.
export async function setGoogleIdToken(token) {
  const value = String(token || "");
  const nextUser = value && tokenIsUsable(value) ? userFromToken(value) : null;
  const previousUid = authState.currentUser?.uid || "";

  if (nextUser) writeStoredToken(value);
  else clearStoredToken();

  authState.currentUser = nextUser;
  authState.ready = true;

  if (previousUid !== (nextUser?.uid || "")) {
    // התחברות חדשה מאפסת המתנה שנקבעה אחרי כישלון חידוש קודם.
    sessionRenewalBlockedUntil = 0;
    if (nextUser) scheduleEmptyFolderCleanup(15 * 1000);
    notifyAuthListeners();
  }
  return authState.currentUser;
}

function bootstrapAuth() {
  if (authState.ready) return;
  const token = readStoredToken();
  authState.currentUser = tokenIsUsable(token) ? userFromToken(token) : null;
  if (!authState.currentUser) clearStoredToken();
  authState.ready = true;
}

let sessionRenewalPromise = null;
let sessionRenewalBlockedUntil = 0;

// חידוש האסימון מול השרת. ריצה אחת בכל רגע נתון, ואחרי כישלון זמני יש
// המתנה קצרה כדי לא להציף את השרת בניסיונות חוזרים.
function renewSessionToken() {
  if (Date.now() < sessionRenewalBlockedUntil) return Promise.resolve("");
  if (!sessionRenewalPromise) {
    sessionRenewalPromise = performSessionRenewal().finally(() => {
      sessionRenewalPromise = null;
    });
  }
  return sessionRenewalPromise;
}

async function performSessionRenewal() {
  const storedToken = readStoredToken();
  if (!decodeJwtPayload(storedToken)?.sub) return "";

  try {
    const session = await verifyGoogleSessionOnServer(storedToken);
    const sessionToken = String(session?.sessionToken || "");
    if (!tokenIsUsable(sessionToken)) {
      // שרת שעדיין לא מנפיק אסימון משלו: ממשיכים עם האסימון הקיים.
      sessionRenewalBlockedUntil = Date.now() + SESSION_RENEW_RETRY_DELAY_MS;
      return "";
    }
    sessionRenewalBlockedUntil = 0;
    await setGoogleIdToken(sessionToken);
    return sessionToken;
  } catch (error) {
    // אסימון שנדחה סופית בשרת אינו שווה ניסיון נוסף.
    if (["invalid_token", "account_unavailable", "email_not_verified", "account_blocked"].includes(error?.code)) {
      await setGoogleIdToken("");
      return "";
    }
    sessionRenewalBlockedUntil = Date.now() + SESSION_RENEW_RETRY_DELAY_MS;
    console.warn("Session renewal failed:", error);
    return "";
  }
}

export function initializeApp(config = {}) {
  return { config, name: "simchas-gallery-cloudflare" };
}

export function getAuth() {
  bootstrapAuth();
  return {
    get currentUser() { return authState.currentUser; },
    useDeviceLanguage() {}
  };
}

export class GoogleAuthProvider {
  setCustomParameters() {}
  static credential(idToken) { return { idToken }; }
}

export async function signInWithCredential(_auth, credential) {
  const user = await setGoogleIdToken(credential?.idToken || "");
  if (!user) {
    const error = new Error("אסימון Google אינו תקין.");
    error.code = "invalid-credential";
    throw error;
  }
  return { user };
}

export async function signOut() {
  await setGoogleIdToken("");
  // ביטול הבחירה האוטומטית מבטיח שבכניסה הבאה ייפתח שוב חלון בחירת החשבון.
  try { window.google?.accounts?.id?.disableAutoSelect(); } catch { /* לא קריטי */ }
}

export function onAuthStateChanged(_auth, callback) {
  bootstrapAuth();
  authState.listeners.add(callback);
  queueMicrotask(() => callback(authState.currentUser));
  return () => authState.listeners.delete(callback);
}

export async function signInAnonymously() { return { user: null }; }
export async function signInWithCustomToken() { return { user: null }; }
export async function signInWithPopup() {
  throw Object.assign(new Error("יש להשתמש בחלון Google."), { code: "google-prompt-required" });
}
export async function signInWithRedirect() {
  throw Object.assign(new Error("יש להשתמש בחלון Google."), { code: "google-prompt-required" });
}
export async function getRedirectResult() { return null; }

export function getFirestore() { return { type: "cloudflare-d1" }; }

function makeReference(type, segments, constraints = []) {
  return { type, segments: segments.map(String), constraints };
}

export function collection(_db, ...segments) { return makeReference("collection", segments); }
export function doc(_db, ...segments) { return makeReference("document", segments); }

// ✅ FIX: הוספת where() שהייתה חסרה לחלוטין — הקוד היה קורס בשקט בכל שימוש בה
export function where(field, operator, value) {
  return { kind: "where", field: String(field), operator: String(operator), value };
}

export function orderBy(field, direction = "asc") {
  return { kind: "orderBy", field: String(field), direction: direction === "desc" ? "desc" : "asc" };
}

export function limit(value) {
  return { kind: "limit", value: Math.max(1, Number(value) || 5000) };
}

export function query(reference, ...constraints) {
  return makeReference(reference.type, reference.segments, constraints);
}

export function increment(amount = 1) {
  return { __cloudflareOperation: "increment", amount: Number(amount) || 0 };
}

function collectionName(reference) {
  return reference.type === "document" ? reference.segments.at(-2) : reference.segments.at(-1);
}

function documentId(reference) {
  return reference.segments.at(-1);
}

// --- קריאות מוקדמות ---
// primeReads(run) מריץ קריאות GET לפני שהגלריה צריכה אותן, והקריאה הראשונה
// לאותה כתובת מצטרפת לבקשה שכבר בדרך במקום לשלוח חדשה. כל תשובה משמשת פעם
// אחת, לאותו משתמש ולזמן קצר; בקשה מוקדמת שנכשלה פשוט נשלחת שוב כרגיל.
const PRIMED_READ_MAX_AGE_MS = 10 * 1000;
const primedReads = new Map();
let priming = false;

// run חייבת לקרוא לפונקציות הקריאה באופן סינכרוני; מה שיוצא אחרי await אינו מוקדם.
export function primeReads(run) {
  priming = true;
  try { return run(); } finally { priming = false; }
}

async function apiRequest(path, options = {}) {
  const isRead = String(options.method || "GET").toUpperCase() === "GET";
  if (isRead && priming) {
    bootstrapAuth();
    const promise = sendApiRequest(path, options);
    promise.catch(() => {});
    primedReads.set(path, { promise, uid: authState.currentUser?.uid, at: Date.now() });
    return promise;
  }
  const primed = isRead ? primedReads.get(path) : null;
  if (primed) {
    primedReads.delete(path);
    if (primed.uid === authState.currentUser?.uid && Date.now() - primed.at < PRIMED_READ_MAX_AGE_MS) {
      try { return await primed.promise; } catch { /* נשלחת בקשה רגילה */ }
    }
  }
  return sendApiRequest(path, options);
}

async function sendApiRequest(path, options = {}) {
  bootstrapAuth();
  const user = authState.currentUser;
  if (!user) {
    const error = new Error("יש להתחבר באמצעות Google.");
    error.code = "unauthenticated";
    throw error;
  }
  const token = await user.getIdToken();
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const method = String(options.method || "GET").toUpperCase();
  const url = `${API_BASE_URL}${path}`;
  const cached = method === "GET" ? etagCache.get(url) : null;
  if (cached) headers.set("If-None-Match", cached.etag);
  const response = await fetch(url, { ...options, headers });
  if (response.status === 304 && cached) {
    rememberEtag(url, cached.etag, cached.payload);
    return cached.payload;
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.message || `שגיאת מסד נתונים (${response.status}).`);
    error.code = payload?.code || "unavailable";
    error.status = response.status;
    throw error;
  }
  if (method === "GET") rememberEtag(url, response.headers?.get?.("ETag"), payload);
  return payload;
}

// הרשומה האחרונה שנגעו בה היא החדשה ביותר במפה; כשהיא מתמלאת נזרקת הישנה.
function rememberEtag(url, etag, payload) {
  if (!etag) return;
  etagCache.delete(url);
  etagCache.set(url, { etag, payload });
  while (etagCache.size > ETAG_CACHE_LIMIT) etagCache.delete(etagCache.keys().next().value);
}

function scheduleEmptyFolderCleanup(delay = EMPTY_FOLDER_CLEANUP_AFTER_WRITE_MS) {
  clearTimeout(emptyFolderCleanupTimer);
  emptyFolderCleanupTimer = setTimeout(() => {
    cleanupEmptyGalleryFolders().catch(error => {
      console.warn("Empty folder cleanup skipped:", error);
    });
  }, Math.max(1000, Number(delay) || EMPTY_FOLDER_CLEANUP_AFTER_WRITE_MS));
}

async function cleanupEmptyGalleryFolders() {
  if (emptyFolderCleanupRunning) return;

  const state = window.state;
  if (!state?.isSuperAdmin || !window.db || !Array.isArray(state.folders)) return;

  const folders = state.folders.filter(folder => {
    const id = String(folder?.id || "").trim();
    return id && id !== "all" && folder?.isDefault !== true;
  });
  // רק תיקייה שסנכרון Drive יצר נמחקת כשהיא ריקה. תיקייה שאדם יצר נשארת עד
  // שמישהו מוחק אותה — ייתכן שהוכנה מראש לאירוע שעוד לא הועלו ממנו תמונות.
  if (!folders.some(folder => folder.syncedFromDrive === true)) return;

  emptyFolderCleanupRunning = true;
  try {
    // המונים מגיעים מהשרת ולא מ-state.images: בדף הגלריה הזיכרון מחזיק רק
    // את התיקייה הפעילה, ותיקייה שעדיין לא נטענה אסור שתיראה ריקה.
    const [imageCounts, pendingCounts] = await Promise.all([
      getCounts(collection(window.db, "artifacts", window.appId, "public", "data", "images"), "folderId"),
      getCounts(collection(window.db, "artifacts", window.appId, "public", "data", "pendingImages"), "folderId")
    ]);
    const foldersById = new Map(folders.map(folder => [String(folder.id), folder]));
    const usedFolderIds = new Set();

    // תיקייה שיש בה פריטים משאירה גם את כל ההורים שלה: גם במבנה של Drive
    // (parentFolderId) וגם בתיקיות המקוננות של הגלריה (parentId).
    const markFolderAndParents = folderId => {
      const queue = [String(folderId || "").trim()];
      const visited = new Set();
      while (queue.length) {
        const currentId = queue.shift();
        if (!currentId || !foldersById.has(currentId) || visited.has(currentId)) continue;
        visited.add(currentId);
        usedFolderIds.add(currentId);
        const currentFolder = foldersById.get(currentId);
        queue.push(String(currentFolder?.parentFolderId || "").trim(), String(currentFolder?.parentId || "").trim());
      }
    };
    // עומק בעץ התיקיות המקוננות: הילדים נמחקים לפני ההורה, כי ה-Worker אינו
    // מוחק תיקייה שעוד יש בה תת־תיקיות.
    const nestedDepth = folder => {
      let depth = 0;
      let current = String(folder?.parentId || "").trim();
      const seen = new Set();
      while (current && foldersById.has(current) && !seen.has(current)) {
        seen.add(current);
        depth += 1;
        current = String(foldersById.get(current)?.parentId || "").trim();
      }
      return depth;
    };

    for (const counts of [imageCounts.counts, pendingCounts.counts]) {
      for (const [folderId, count] of Object.entries(counts)) {
        if (count > 0) markFolderAndParents(folderId);
      }
    }
    for (const folder of folders) {
      if (folder.syncedFromDrive !== true) markFolderAndParents(folder.id);
    }

    const emptyFolders = folders
      .filter(folder => !usedFolderIds.has(String(folder.id)))
      .sort((a, b) => {
        const nestedA = nestedDepth(a);
        const nestedB = nestedDepth(b);
        if (nestedA !== nestedB) return nestedB - nestedA;
        const depthA = Number(a?.driveDepth) || 0;
        const depthB = Number(b?.driveDepth) || 0;
        if (depthA !== depthB) return depthB - depthA;
        return String(b?.parentFolderId || "").length - String(a?.parentFolderId || "").length;
      });

    if (!emptyFolders.length) return;

    const removedIds = new Set();
    for (const folder of emptyFolders) {
      const folderId = String(folder.id || "").trim();
      if (!folderId) continue;
      try {
        await apiRequest(`/data/folders/${encodeURIComponent(folderId)}`, { method: "DELETE" });
        removedIds.add(folderId);
      } catch (error) {
        console.warn(`Could not delete empty folder ${folderId}:`, error);
      }
    }

    if (removedIds.size) {
      state.folders = (state.folders || []).filter(folder => !removedIds.has(String(folder?.id || "")));
      if (removedIds.has(String(state.activeFolderId || ""))) state.activeFolderId = "all";
      window.renderFolders?.();
      window.renderImages?.();
      window.populateFolderSelects?.();
      window.updateAdminOverview?.();
    }
  } finally {
    emptyFolderCleanupRunning = false;
  }
}

function documentSnapshot(id, data, exists = true) {
  return {
    id,
    exists: () => exists,
    data: () => exists ? structuredClone(data || {}) : undefined
  };
}

export async function getDoc(reference) {
  const name = encodeURIComponent(collectionName(reference));
  const id = encodeURIComponent(documentId(reference));
  try {
    const payload = await apiRequest(`/data/${name}/${id}`);
    return documentSnapshot(payload.id, payload.data, true);
  } catch (error) {
    if (error.status === 404) return documentSnapshot(documentId(reference), undefined, false);
    throw error;
  }
}

// פרמטרי הרשימה מתוך אילוצי השאילתה. where על שדה מהרשימה הסגורה הופך
// לסינון בשרת; where('id', 'in', [...]) הופך ל-?ids=; כל השאר נשלח כפי
// שהיה, כמידע בלבד שה-Worker מתעלם ממנו.
function listRequestParams(reference) {
  const params = new URLSearchParams();
  // בלי limit() מפורש נטענים כל המסמכים באוסף. הקריאה עצמה עדיין מחולקת
  // לעמודים של DATA_PAGE_SIZE כדי שתשובה בודדת לא תגדל בלי גבול.
  let requestedLimit = Infinity;
  for (const constraint of reference.constraints || []) {
    if (constraint.kind === "orderBy") {
      params.set("orderBy", constraint.field);
      params.set("direction", constraint.direction);
    } else if (constraint.kind === "limit") {
      requestedLimit = constraint.value;
    } else if (constraint.kind === "where") {
      if (constraint.operator === "==" && SERVER_FILTER_FIELDS.has(constraint.field)) {
        params.set(constraint.field, String(constraint.value ?? ""));
      } else if (constraint.operator === "in" && constraint.field === "id") {
        const ids = (Array.isArray(constraint.value) ? constraint.value : []).map(String).filter(Boolean);
        params.set("ids", ids.join(","));
      } else {
        params.append("where", JSON.stringify({
          field: constraint.field,
          op: constraint.operator,
          value: constraint.value
        }));
      }
    }
  }
  return { params, requestedLimit };
}

function querySnapshot(docs) {
  return {
    docs,
    empty: docs.length === 0,
    size: docs.length,
    forEach: callback => docs.forEach(callback)
  };
}

async function fetchListPage(name, params) {
  const payload = await apiRequest(`/data/${name}?${params}`);
  const docs = (payload.documents || []).map(item => documentSnapshot(item.id, item.data, true));
  return {
    docs,
    hasMore: Boolean(payload.hasMore),
    nextCursor: typeof payload.nextCursor === "string" && payload.nextCursor ? payload.nextCursor : null
  };
}

// עמוד אחד בלבד, עם הסמן להמשך. זה הבסיס לטעינה לפי תיקייה: הגלריה
// מבקשת את העמוד הראשון מיד ואת הבאים רק כשצריך.
export async function getDocsPage(reference, { after = null, offset = 0, pageSize = DATA_PAGE_SIZE } = {}) {
  const { params, requestedLimit } = listRequestParams(reference);
  params.set("limit", String(Math.max(1, Math.min(DATA_PAGE_SIZE, Number(pageSize) || DATA_PAGE_SIZE, requestedLimit))));
  if (after) params.set("after", after);
  else if (offset > 0) params.set("offset", String(offset));
  const page = await fetchListPage(encodeURIComponent(collectionName(reference)), params);
  return { ...querySnapshot(page.docs), hasMore: page.hasMore, nextCursor: page.nextCursor };
}

export async function getDocs(reference) {
  const { params, requestedLimit } = listRequestParams(reference);
  const name = encodeURIComponent(collectionName(reference));
  const allDocs = [];
  // העמודים ממשיכים בסמן של השורה האחרונה, ולכן כתיבה בין עמוד לעמוד אינה
  // מזיזה אותם. המזהים שכבר נאספו נשארים כרשת ביטחון זולה מול כפילויות.
  const seenIds = new Set();
  let offset = 0;
  let after = null;

  while (allDocs.length < requestedLimit) {
    params.set("limit", String(Math.min(DATA_PAGE_SIZE, requestedLimit - allDocs.length)));
    if (after) params.set("after", after);
    else if (offset > 0) params.set("offset", String(offset));

    const page = await fetchListPage(name, params);
    for (const snapshot of page.docs) {
      if (seenIds.has(snapshot.id)) continue;
      seenIds.add(snapshot.id);
      allDocs.push(snapshot);
    }

    if (!page.hasMore || page.docs.length === 0) break;
    // Worker שעדיין אינו מחזיר סמן — ממשיכים ב-OFFSET כבעבר.
    if (page.nextCursor) after = page.nextCursor;
    else offset += page.docs.length;
  }

  return querySnapshot(allDocs);
}

function listMetaParams(reference) {
  const { params } = listRequestParams(reference);
  params.delete("orderBy");
  params.delete("direction");
  return params;
}

// מספר המסמכים שעונים לסינון, בלי להוריד אותם: GET /data/<אוסף>/count.
export async function getCount(reference) {
  const params = listMetaParams(reference);
  const query = params.toString();
  const payload = await apiRequest(`/data/${encodeURIComponent(collectionName(reference))}/count${query ? `?${query}` : ""}`);
  return Number(payload.count) || 0;
}

// מונים מקובצים לפי שדה, בבקשה אחת: GET /data/<אוסף>/counts?by=folderId.
export async function getCounts(reference, field = "folderId") {
  const params = listMetaParams(reference);
  params.set("by", String(field));
  const payload = await apiRequest(`/data/${encodeURIComponent(collectionName(reference))}/counts?${params}`);
  const counts = {};
  for (const [key, value] of Object.entries(payload.counts || {})) counts[key] = Number(value) || 0;
  return { total: Number(payload.total) || 0, counts };
}

// מסמכים לפי רשימת מזהים (למשל המועדפים), בקבוצות שה-Worker מקבל.
export async function getDocsByIds(reference, ids) {
  const unique = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))];
  const docs = [];
  for (let index = 0; index < unique.length; index += DATA_IDS_CHUNK) {
    const chunk = unique.slice(index, index + DATA_IDS_CHUNK);
    const constraints = [...(reference.constraints || []).filter(item => item.kind !== "limit"), where("id", "in", chunk)];
    const page = await getDocsPage(makeReference(reference.type, reference.segments, constraints), { pageSize: chunk.length });
    docs.push(...page.docs);
  }
  return querySnapshot(docs);
}

async function legacyConversationMutation(conversationUid, action, payload = {}) {
  // שכבת תאימות זמנית: שומרת על הצ'אט פעיל עד שה־Worker החדש נפרס ידנית.
  // לאחר הפריסה כל הפעולות עוברות למסלול האטומי /chat/messages.
  const path = `/data/userProfiles/${encodeURIComponent(conversationUid)}`;
  const current = await apiRequest(path);
  const profile = current?.data || {};
  let messages = Array.isArray(profile.messages) ? [...profile.messages] : [];
  const now = Date.now();
  const fromAdmin = window.state?.isSuperAdmin === true;

  if (action === "append") {
    const source = payload?.message || {};
    const message = {
      id: String(source.id || crypto.randomUUID()),
      text: String(source.text || "").trim().slice(0, 1500),
      direction: fromAdmin ? "admin_to_user" : "user_to_admin",
      sender: window.state?.currentUser?.displayName || (fromAdmin ? "מנהל הגלריה" : "משתמש"),
      senderUid: window.state?.currentUser?.uid || "",
      recipientUid: fromAdmin ? conversationUid : "gallery-admin",
      sentAt: now,
      read: !fromAdmin,
      readAt: fromAdmin ? null : now,
      readByAdmin: fromAdmin,
      readByAdminAt: fromAdmin ? now : null,
      ...(source.attachment ? { attachment: source.attachment } : {}),
      ...(source.sticker ? { sticker: source.sticker } : {})
    };
    if (!messages.some(item => String(item?.id || "") === message.id)) messages.unshift(message);
  } else if (action === "mark_read") {
    messages = messages.map(message => {
      const direction = message?.direction === "user_to_admin" ? "user_to_admin" : "admin_to_user";
      if (fromAdmin && direction === "user_to_admin" && message.readByAdmin !== true) {
        return { ...message, readByAdmin: true, readByAdminAt: now };
      }
      if (!fromAdmin && direction === "admin_to_user" && message.read !== true) {
        return { ...message, read: true, readAt: now };
      }
      return message;
    });
  } else if (action === "delete") {
    const messageId = String(payload?.messageId || "");
    messages = messages.filter(message => String(message?.id || "") !== messageId);
  } else {
    throw new Error("פעולת הצ'אט אינה נתמכת.");
  }

  messages = messages
    .sort((a, b) => Number(b?.sentAt || 0) - Number(a?.sentAt || 0))
    .slice(0, 150);
  await apiRequest(path, {
    method: "PUT",
    body: JSON.stringify({
      data: {
        messages,
        ...(action === "append" && !fromAdmin ? { supportStatus: "open" } : {})
      },
      merge: true
    })
  });
  return { success: true, messages, legacyFallback: true };
}

export async function mutateConversationMessages(conversationUid, action, payload = {}) {
  const safeUid = String(conversationUid || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 160);
  if (!safeUid) throw new Error("מזהה השיחה אינו תקין.");
  const requestBody = JSON.stringify({ conversationUid: safeUid, action, ...payload });
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await apiRequest("/chat/messages", { method: "POST", body: requestBody });
    } catch (error) {
      if (error?.status === 404) {
        return legacyConversationMutation(safeUid, action, payload);
      }
      lastError = error;
      const retryable = !error?.status || error.status >= 500 || error.status === 409;
      if (!retryable || attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
    }
  }
  throw lastError;
}

export async function deleteConversationAttachmentObject(key) {
  const safeKey = String(key || "");
  if (!safeKey.startsWith("chat/")) return { success: false, skipped: true };
  const encodedKey = safeKey.split("/").map(encodeURIComponent).join("/");
  return apiRequest(`/media/${encodedKey}`, { method: "DELETE" });
}

export async function setDoc(reference, data, options = {}) {
  const name = collectionName(reference);
  const result = await apiRequest(
    `/data/${encodeURIComponent(name)}/${encodeURIComponent(documentId(reference))}`,
    { method: "PUT", body: JSON.stringify({ data, merge: options?.merge === true }) }
  );
  if (["images", "pendingImages", "folders"].includes(name)) {
    scheduleEmptyFolderCleanup(EMPTY_FOLDER_CLEANUP_AFTER_WRITE_MS);
  }
  return result;
}

export async function updateDoc(reference, data) {
  return setDoc(reference, data, { merge: true });
}

export async function deleteDoc(reference) {
  const name = collectionName(reference);
  const result = await apiRequest(
    `/data/${encodeURIComponent(name)}/${encodeURIComponent(documentId(reference))}`,
    { method: "DELETE" }
  );
  if (["images", "pendingImages", "folders"].includes(name)) {
    scheduleEmptyFolderCleanup(EMPTY_FOLDER_CLEANUP_AFTER_DELETE_MS);
  }
  return result;
}

// --- התחברות באמצעות חלון Google הרשמי (Google Identity Services) ---
let googleButtonLibraryPromise = null;

function waitForGoogleIdentityLibrary() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (googleButtonLibraryPromise) return googleButtonLibraryPromise;
  googleButtonLibraryPromise = new Promise((resolve, reject) => {
    let attempts = 0;
    const check = () => {
      const googleIdentity = window.google?.accounts?.id;
      if (googleIdentity) { resolve(googleIdentity); return; }
      attempts += 1;
      if (attempts >= GOOGLE_LIBRARY_MAX_ATTEMPTS) {
        // ✅ FIX: הודעת שגיאה ברורה יותר למשתמש
        reject(new Error("ספריית ההתחברות של Google לא נטענה. רענן את הדף ונסה שוב."));
        return;
      }
      setTimeout(check, 250);
    };
    check();
  });
  return googleButtonLibraryPromise;
}

let googleIdentityInitialized = false;
let officialButtonsInstalled = false;
let googleButtonObserver = null;

function ensureGoogleIdentityInitialized(googleIdentity) {
  if (googleIdentityInitialized) return;
  googleIdentity.initialize({
    client_id: GOOGLE_WEB_CLIENT_ID,
    callback: handleOfficialGoogleCredential,
    context: "signin",
    ux_mode: "popup",
    // בחירה אוטומטית מבוטלת כדי שהמשתמש יוכל לבחור חשבון בכל כניסה.
    auto_select: false,
    cancel_on_tap_outside: false,
    use_fedcm_for_prompt: true,
    use_fedcm_for_button: true,
    itp_support: true
  });
  googleIdentityInitialized = true;
}

// כל הדפדפנים מקבלים את הכפתור הרשמי של Google במקום כפתור האתר. ספריית
// Google Identity Services מנהלת בעצמה את FedCM ואת בקשת OAuth התקינה.
// הלחיצה חייבת להיות לחיצת משתמש אמיתית על הכפתור של Google — אין להפעיל
// navigator.credentials.get או לחיצה תכנותית, שיצרו בקשת OAuth פגומה.
function renderOfficialGoogleButton(host, googleIdentity) {
  host.replaceChildren();
  const width = Math.round(host.getBoundingClientRect().width || 320);
  googleIdentity.renderButton(host, {
    type: "standard",
    theme: "outline",
    size: "large",
    text: "signin_with",
    shape: "pill",
    logo_alignment: "left",
    locale: "he",
    width: Math.max(240, Math.min(400, width))
  });
}

function findSiteGoogleButtons(root = document) {
  if (!root?.querySelectorAll) return [];
  return [...root.querySelectorAll(
    'button[onclick*="signInWithGoogleAccount"], a[onclick*="signInWithGoogleAccount"]'
  )];
}

function replaceSiteButtonWithOfficialButton(button, googleIdentity) {
  if (!button?.isConnected || button.dataset.officialGoogleButtonInstalled === "true") return;
  button.dataset.officialGoogleButtonInstalled = "true";

  const host = document.createElement("div");
  host.dataset.officialGoogleButtonHost = "true";
  host.setAttribute("role", "group");
  host.setAttribute("aria-label", "התחברות באמצעות Google");
  host.style.cssText = "display:flex;justify-content:center;align-items:center;width:100%;min-height:44px;direction:ltr;";
  if (button.id) host.id = button.id;

  button.replaceWith(host);
  renderOfficialGoogleButton(host, googleIdentity);
}

// מתקין את כפתורי Google הרשמיים פעם אחת ומשגיח גם על חלקי ממשק שנבנים
// מאוחר יותר. FedCM, כשהוא זמין, מופעל על ידי ספריית Google עצמה.
async function installOfficialGoogleButtons() {
  if (officialButtonsInstalled) return true;

  let googleIdentity;
  try {
    googleIdentity = await waitForGoogleIdentityLibrary();
  } catch (error) {
    console.error("Google Identity Services failed to load:", error);
    return false;
  }

  ensureGoogleIdentityInitialized(googleIdentity);
  officialButtonsInstalled = true;

  const install = root => {
    for (const button of findSiteGoogleButtons(root)) {
      replaceSiteButtonWithOfficialButton(button, googleIdentity);
    }
  };
  install();

  // חלקים של הממשק נבנים אחרי טעינת הדף.
  googleButtonObserver?.disconnect();
  googleButtonObserver = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches?.('button[onclick*="signInWithGoogleAccount"], a[onclick*="signInWithGoogleAccount"]')) {
          replaceSiteButtonWithOfficialButton(node, googleIdentity);
        }
        install(node);
      }
    }
  });
  googleButtonObserver.observe(document.documentElement, { childList: true, subtree: true });
  return true;
}

async function handleOfficialGoogleCredential(response) {
  const idToken = String(response?.credential || "");
  if (!idToken) {
    window.showNotification?.("Google לא החזירה פרטי התחברות. נסה להתחבר שוב.", false);
    return null;
  }
  try {
    const user = await setGoogleIdToken(idToken);
    if (!user) throw new Error("אסימון Google אינו תקין. נסה להתחבר שוב.");

    // אימות האסימון בצד השרת לפני שמכריזים על התחברות מוצלחת.
    const session = await verifyGoogleSessionOnServer(idToken);
    // אסימון Google תקף כשעה בלבד. השרת מחזיר במקומו אסימון התחברות ארוך
    // טווח, וזה מה שנשמר בדפדפן — כך ההתחברות נשמרת עד ליציאה מהחשבון.
    if (tokenIsUsable(session?.sessionToken)) await setGoogleIdToken(session.sessionToken);
    const displayName = session?.user?.displayName || user.displayName;
    // כשהשרת עדיין לא מכיר את הנתיב, מצב האישור מגיע מסנכרון הפרופיל הרגיל.
    const awaitingApproval = session?.user ? session.user.status !== "approved" : false;
    window.showNotification?.(
      awaitingApproval
        ? `שלום ${displayName}, בקשת ההצטרפות נשלחה לאישור מנהל.`
        : `שלום ${displayName}, התחברת בהצלחה.`,
      true
    );
    return user;
  } catch (error) {
    console.error("Google sign-in failed:", error);
    window.reportClientError?.(error, "sign-in");
    // אסימון שנדחה בשרת לא נשאר בדפדפן.
    if (["invalid_token", "account_unavailable", "email_not_verified", "account_blocked"].includes(error?.code)) {
      await setGoogleIdToken("");
    }
    window.showNotification?.(error?.message || "ההתחברות באמצעות Google נכשלה.", false);
    return null;
  }
}

async function verifyGoogleSessionOnServer(idToken) {
  const response = await fetch(`${API_BASE_URL}/auth/session`, {
    method: "POST",
    headers: { Authorization: `Bearer ${idToken}` }
  });

  // ה־Worker נפרס בנפרד מהאתר, ולכן ייתכן שהאתר כבר עודכן והשרת עדיין לא.
  // במצב הזה ממשיכים בלי הבדיקה הנוספת: כל בקשת נתונים מאמתת ממילא את
  // האסימון מול Google מחדש, כך שאין כאן ויתור על אבטחה.
  if (response.status === 404) {
    console.warn("Worker route POST /auth/session is not deployed yet; continuing without the extra sign-in check.");
    return null;
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.message || `אימות ההתחברות בשרת נכשל (${response.status}).`);
    error.code = payload?.code || "session_verification_failed";
    error.status = response.status;
    throw error;
  }
  return payload;
}

// פותח את חלון בחירת החשבון הרשמי של Google. אין כאן שום רשימת חשבונות
// מקומית — כל התצוגה מגיעה מ־Google עצמה.
export async function openGoogleAccountChooser() {
  const installed = await installOfficialGoogleButtons();
  window.showNotification?.(
    installed
      ? "לחץ על כפתור Google הרשמי כדי לבחור חשבון."
      : "ספריית ההתחברות של Google לא נטענה. בדוק את החיבור לאינטרנט או חוסם פרסומות, ורענן את הדף.",
    installed
  );
  return false;
}

// כל כפתור "התחבר באמצעות Google" באתר קורא לפונקציה הזו.
window.signInWithGoogleAccount = openGoogleAccountChooser;
window.openGoogleAccountChooser = openGoogleAccountChooser;

// מחליפים את כפתורי האתר בכפתור הרשמי כבר בטעינה, כדי שההתחברות תושלם
// בלחיצת משתמש אחת ובמסלול היחיד שנתמך על ידי Google Identity Services.
function startOfficialGoogleButtonSetup() {
  installOfficialGoogleButtons().catch(error => {
    console.warn("Installing the official Google buttons failed:", error);
  });
}

// התחברות או התנתקות בלשונית אחת משתקפת מיד בכל שאר הלשוניות הפתוחות,
// כי כולן חולקות את אותו אחסון קבוע.
function watchAuthStorageChanges() {
  window.addEventListener("storage", event => {
    // מחיקת האחסון כולו מגיעה עם key ריק.
    if (event.key !== null && event.key !== TOKEN_STORAGE_KEY) return;
    const token = readStoredToken();
    setGoogleIdToken(tokenIsUsable(token) ? token : "").catch(error => {
      console.warn("Syncing the sign-in state between tabs failed:", error);
    });
  });
}

// בדיקה תקופתית שמחדשת את האסימון הרבה לפני שתוקפו פג, כך שהמשתמש נשאר
// מחובר גם אחרי שהאתר נשאר פתוח ימים ארוכים.
function startSessionRenewalWatch() {
  const checkSession = () => {
    bootstrapAuth();
    if (!authState.currentUser) return;
    if (tokenNeedsRenewal(readStoredToken())) {
      renewSessionToken().catch(error => {
        console.warn("Session renewal failed:", error);
      });
    }
  };

  setInterval(checkSession, SESSION_RENEW_CHECK_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkSession();
  });
  checkSession();
}

// רק בדפדפן אמיתי. בסביבת בדיקות אין מאזיני חלון, ואין טעם בטיימרים.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  watchAuthStorageChanges();
  startSessionRenewalWatch();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startOfficialGoogleButtonSetup, { once: true });
} else {
  startOfficialGoogleButtonSetup();
}
